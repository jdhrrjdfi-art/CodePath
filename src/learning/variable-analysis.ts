export const variableAnalysisSource = String.raw`
    def analyze_variables(tree):
        import math
        bindings = {"print": {"kind": "builtin", "name": "print"}, "sum": {"kind": "builtin", "name": "sum"}}
        histories = {}
        printed = []
        functions = {"add": "+", "sub": "-", "mul": "*", "truediv": "/"}
        operations = {ast.Add: "+", ast.Sub: "-", ast.Mult: "*", ast.Div: "/"}
        class UnsupportedVariables(Exception):
            def __init__(self, node, reason):
                self.line = getattr(node, "lineno", None)
                self.reason = reason
        def fail(node, reason="unsupported-syntax"):
            raise UnsupportedVariables(node, reason)
        def scalar(value, node, origins=None):
            if type(value) not in (str, int, float) or (type(value) is str and len(value) > 2000) or (type(value) in (int, float) and (not math.isfinite(value) or abs(value) > 1000000000)):
                fail(node, "value-limit")
            if len(origins or {}) > 30:
                fail(node, "binding-limit")
            return {"kind": "scalar", "value": value, "origins": origins or {}}
        def binary(operator, left, right, node):
            if left.get("kind") != "scalar" or right.get("kind") != "scalar":
                fail(node)
            first, second = left["value"], right["value"]
            if type(first) is str or type(second) is str:
                if operator != "+" or type(first) is not str or type(second) is not str or len(first) + len(second) > 2000:
                    fail(node)
                value = first + second
            elif operator == "+":
                value = first + second
            elif operator == "-":
                value = first - second
            elif operator == "*":
                value = first * second
            else:
                value = first / second
            return scalar(value, node, {**left["origins"], **right["origins"]})
        def resolve(node, depth=0):
            if depth > 24:
                fail(node, "expression-limit")
            if isinstance(node, ast.Constant):
                return scalar(node.value, node)
            if isinstance(node, ast.Name):
                if node.id not in bindings or node.id.startswith("__"):
                    fail(node, "unknown-binding")
                value = bindings[node.id]
                if value.get("kind") != "scalar":
                    return value
                return scalar(value["value"], node, {**value["origins"], node.id: histories[node.id]})
            if isinstance(node, (ast.Tuple, ast.List)):
                if len(node.elts) > 30:
                    fail(node, "collection-limit")
                return {"kind": "sequence", "items": [resolve(item, depth + 1) for item in node.elts]}
            if isinstance(node, ast.UnaryOp) and isinstance(node.op, (ast.USub, ast.UAdd)):
                value = resolve(node.operand, depth + 1)
                if value.get("kind") != "scalar" or type(value["value"]) not in (int, float):
                    fail(node)
                return scalar(-value["value"] if isinstance(node.op, ast.USub) else value["value"], node, value["origins"])
            if isinstance(node, ast.BinOp) and type(node.op) in operations:
                return binary(operations[type(node.op)], resolve(node.left, depth + 1), resolve(node.right, depth + 1), node)
            if isinstance(node, ast.Attribute):
                owner = resolve(node.value, depth + 1)
                if owner.get("kind") == "module" and node.attr in functions:
                    return {"kind": "builtin", "name": "operator." + node.attr}
                fail(node)
            if isinstance(node, ast.Call):
                function = resolve(node.func, depth + 1)
                if function.get("kind") != "builtin" or node.keywords:
                    fail(node)
                arguments = [resolve(item, depth + 1) for item in node.args]
                if function["name"] == "sum" and len(arguments) in (1, 2) and arguments[0].get("kind") == "sequence":
                    value = arguments[1] if len(arguments) == 2 else scalar(0, node)
                    for item in arguments[0]["items"]:
                        value = binary("+", value, item, node)
                    return value
                if function["name"].startswith("operator.") and len(arguments) == 2:
                    return binary(functions[function["name"][9:]], arguments[0], arguments[1], node)
                fail(node)
            fail(node)
        def bind(target, value):
            if isinstance(target, ast.Name) and not target.id.startswith("__"):
                if value.get("kind") == "scalar":
                    history = [*histories.get(target.id, []), value["value"]]
                    if len(history) > 30:
                        fail(target, "history-limit")
                    histories[target.id] = history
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
                if isinstance(statement, ast.Assign):
                    value = resolve(statement.value)
                    for target in statement.targets:
                        bind(target, value)
                elif isinstance(statement, ast.AnnAssign) and statement.value is not None and isinstance(statement.annotation, ast.Name):
                    bind(statement.target, resolve(statement.value))
                elif isinstance(statement, ast.AugAssign) and isinstance(statement.target, ast.Name) and type(statement.op) in operations:
                    bind(statement.target, binary(operations[type(statement.op)], resolve(statement.target), resolve(statement.value), statement))
                elif isinstance(statement, ast.Import):
                    for alias in statement.names:
                        if alias.name != "operator":
                            fail(statement, "unsupported-import")
                        bindings[alias.asname or alias.name] = {"kind": "module"}
                elif isinstance(statement, ast.ImportFrom):
                    if statement.module != "operator" or statement.level:
                        fail(statement, "unsupported-import")
                    for alias in statement.names:
                        if alias.name not in functions:
                            fail(statement, "unsupported-import")
                        bindings[alias.asname or alias.name] = {"kind": "builtin", "name": "operator." + alias.name}
                elif isinstance(statement, ast.Expr) and isinstance(statement.value, ast.Constant) and type(statement.value.value) is str:
                    continue
                elif isinstance(statement, ast.Expr) and isinstance(statement.value, ast.Call):
                    call = statement.value
                    function = resolve(call.func)
                    if function != {"kind": "builtin", "name": "print"} or len(call.args) != 1:
                        fail(call, "printed-expression")
                    for keyword in call.keywords:
                        if keyword.arg == "end" and isinstance(keyword.value, ast.Constant) and keyword.value.value in ("", "\n"):
                            continue
                        if keyword.arg == "flush" and isinstance(keyword.value, ast.Constant) and type(keyword.value.value) is bool:
                            continue
                        fail(keyword, "unsupported-print-option")
                    argument = call.args[0]
                    if not isinstance(argument, (ast.Name, ast.Constant)):
                        fail(argument, "printed-expression")
                    value = resolve(argument)
                    if value.get("kind") != "scalar":
                        fail(argument, "printed-expression")
                    printed.append({"value": value["value"], "reference": isinstance(argument, ast.Name), "bindings": [{"name": name, "values": values} for name, values in value["origins"].items()], "line": getattr(argument, "lineno", None)})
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
        except UnsupportedVariables as error:
            return {"version": 1, "supported": False, "printed": [], "reason": error.reason, "line": error.line}
        except (ArithmeticError, TypeError, ValueError):
            return {"version": 1, "supported": False, "printed": [], "reason": "expression-error"}
`;
