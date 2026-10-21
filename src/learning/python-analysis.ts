export const arithmeticAnalysisSource = String.raw`
    def analyze_arithmetic(tree):
        bindings = {}
        printed = []
        operations = {ast.Add: "+", ast.Sub: "-", ast.Mult: "*", ast.Div: "/"}
        functions = {"add": "+", "sub": "-", "mul": "*", "truediv": "/"}
        class UnsupportedArithmetic(Exception):
            def __init__(self, node, reason="unsupported-syntax"):
                self.line = getattr(node, "lineno", 1)
                self.reason = reason
        def fail(node, reason="unsupported-syntax"):
            raise UnsupportedArithmetic(node, reason)
        def number(value, node):
            if type(value) not in (int, float) or abs(value) > 1000000000:
                fail(node, "numeric-limit")
            return {"kind": "number", "value": value, "line": node.lineno}
        def numeric_expression(value, node):
            if value.get("kind") not in ("number", "operation"):
                fail(node, "expected-number")
            return value
        def binary(operator_name, left, right, node):
            stack = [(left, 1), (right, 1)]
            count = 1
            while stack:
                item, depth = stack.pop()
                count += 1
                if count > 500 or depth > 24:
                    fail(node, "expression-limit")
                if item.get("kind") == "operation":
                    stack.extend((child, depth + 1) for child in item["operands"])
            return {"kind": "operation", "operator": operator_name, "operands": [numeric_expression(left, node), numeric_expression(right, node)], "line": node.lineno}
        def resolve(node, depth=0):
            if depth > 24:
                fail(node, "expression-depth")
            if isinstance(node, ast.Constant):
                return number(node.value, node)
            if isinstance(node, ast.Name):
                if node.id in bindings:
                    return bindings[node.id]
                if node.id in ("print", "sum"):
                    return {"kind": "builtin", "name": node.id}
                fail(node, "unknown-binding")
            if isinstance(node, ast.Attribute):
                owner = resolve(node.value, depth + 1)
                if owner.get("kind") == "module" and owner.get("name") == "operator" and node.attr in functions:
                    return {"kind": "builtin", "name": "operator." + node.attr}
                fail(node)
            if isinstance(node, (ast.List, ast.Tuple)):
                if len(node.elts) > 30:
                    fail(node, "collection-limit")
                return {"kind": "sequence", "items": [resolve(item, depth + 1) for item in node.elts]}
            if isinstance(node, ast.UnaryOp) and isinstance(node.op, (ast.USub, ast.UAdd)):
                value = resolve(node.operand, depth + 1)
                if value.get("kind") != "number":
                    fail(node)
                return number(-value["value"] if isinstance(node.op, ast.USub) else value["value"], node)
            if isinstance(node, ast.BinOp) and type(node.op) in operations:
                return binary(operations[type(node.op)], resolve(node.left, depth + 1), resolve(node.right, depth + 1), node)
            if isinstance(node, ast.Call):
                function = resolve(node.func, depth + 1)
                if function.get("kind") != "builtin" or node.keywords:
                    fail(node)
                name = function["name"]
                arguments = [resolve(item, depth + 1) for item in node.args]
                if name == "sum" and len(arguments) in (1, 2) and arguments[0].get("kind") == "sequence":
                    if len(arguments) == 2 and not (arguments[1].get("kind") == "number" and arguments[1]["value"] == 0):
                        fail(node)
                    values = arguments[0]["items"]
                    if not values:
                        return number(0, node)
                    value = numeric_expression(values[0], node)
                    for item in values[1:]:
                        value = binary("+", value, item, node)
                    return value
                if name.startswith("operator.") and name[9:] in functions and len(arguments) == 2:
                    return binary(functions[name[9:]], arguments[0], arguments[1], node)
                fail(node)
            fail(node)
        def bind(target, value):
            if isinstance(target, ast.Name) and not target.id.startswith("__"):
                bindings[target.id] = value
                return
            if isinstance(target, (ast.Tuple, ast.List)) and value.get("kind") == "sequence" and len(target.elts) == len(value["items"]):
                for child, item in zip(target.elts, value["items"]):
                    bind(child, item)
                return
            fail(target, "unsupported-assignment")
        try:
            if len(list(ast.walk(tree))) > 2000 or len(tree.body) > 200:
                fail(tree, "program-limit")
            for statement in tree.body:
                if isinstance(statement, ast.Import):
                    for alias in statement.names:
                        if alias.name != "operator":
                            fail(statement, "unsupported-import")
                        bindings[alias.asname or alias.name] = {"kind": "module", "name": "operator"}
                elif isinstance(statement, ast.ImportFrom):
                    if statement.module != "operator" or statement.level:
                        fail(statement, "unsupported-import")
                    for alias in statement.names:
                        if alias.name not in functions:
                            fail(statement, "unsupported-import")
                        bindings[alias.asname or alias.name] = {"kind": "builtin", "name": "operator." + alias.name}
                elif isinstance(statement, ast.Assign):
                    value = resolve(statement.value)
                    for target in statement.targets:
                        bind(target, value)
                elif isinstance(statement, ast.AnnAssign) and statement.value is not None and isinstance(statement.annotation, ast.Name):
                    bind(statement.target, resolve(statement.value))
                elif isinstance(statement, ast.AugAssign) and isinstance(statement.target, ast.Name) and type(statement.op) in operations:
                    previous = bindings.get(statement.target.id)
                    if previous is None:
                        fail(statement, "unknown-binding")
                    bind(statement.target, binary(operations[type(statement.op)], previous, resolve(statement.value), statement))
                elif isinstance(statement, ast.Expr) and isinstance(statement.value, ast.Constant) and isinstance(statement.value.value, str):
                    continue
                elif isinstance(statement, ast.Expr) and isinstance(statement.value, ast.Call):
                    call = statement.value
                    function = resolve(call.func)
                    if function != {"kind": "builtin", "name": "print"} or len(call.args) != 1:
                        fail(statement)
                    for keyword in call.keywords:
                        if keyword.arg == "end" and isinstance(keyword.value, ast.Constant) and keyword.value.value in ("", "\n"):
                            continue
                        if keyword.arg == "flush" and isinstance(keyword.value, ast.Constant) and type(keyword.value.value) is bool:
                            continue
                        fail(keyword, "unsupported-print-option")
                    if isinstance(call.args[0], ast.Constant) and isinstance(call.args[0].value, str):
                        fail(call.args[0], "literal-text-output")
                    printed.append(numeric_expression(resolve(call.args[0]), call.args[0]))
                    if len(printed) > 10:
                        fail(statement, "print-limit")
                elif isinstance(statement, ast.Expr):
                    resolve(statement.value)
                else:
                    fail(statement)
            result = {"version": 1, "supported": True, "printed": printed}
            if len(json.dumps(result)) > 16000:
                fail(tree, "trace-limit")
            return result
        except UnsupportedArithmetic as error:
            return {"version": 1, "supported": False, "printed": [], "reason": error.reason, "line": error.line}
`;
