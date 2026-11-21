const stringLiteral = JSON.stringify;
const cString = value => stringLiteral(value).replaceAll('?', '\\?');
const program = (header, statement, footer = '', indent = '    ') => lines =>
  [header, ...lines.map(line => indent + statement(line)), footer].filter(Boolean).join('\n');

export const compiledLineOutput = {
  rust: {
    command:'println!',
    source:program('fn main() {', line => 'println!("{}", '+stringLiteral(line)+');', '}'),
    entryNote:['Rust начинает выполнение с fn main. Макрос println! печатает строку и добавляет перенос.',
      'Rust starts in fn main. The println! macro prints a line and adds a newline.'],
    lineNote:['В println! отметка {} задаёт место для текста из следующего аргумента.',
      'In println!, {} is where the text from the next argument is inserted.'],
  },
  c: {
    command:'puts',
    source:program('#include <stdio.h>\n\nint main(void) {', line => 'puts('+cString(line)+');', '    return 0;\n}'),
    entryNote:['Программа начинается с main. Заголовок stdio.h объявляет puts.',
      'The program starts in main. The stdio.h header declares puts.'],
    lineNote:['Функция puts печатает строку из кавычек и добавляет перенос.',
      'The puts function prints the quoted string and adds a newline.'],
  },
  cpp: {
    command:'std::cout',
    source:program('#include <iostream>\n\nint main() {', line => 'std::cout << '+cString(line)+" << '\\n';", '}'),
    entryNote:['Заголовок iostream даёт доступ к потоку вывода std::cout. Программа начинается с main.',
      'The iostream header provides the output stream std::cout. The program starts in main.'],
    lineNote:['Оператор << отправляет текст в std::cout. Символ \\n завершает строку.',
      'The << operator sends the text to std::cout. The \\n character ends the line.'],
  },
  go: {
    command:'fmt.Println',
    source:program('package main\n\nimport "fmt"\n\nfunc main() {', line => 'fmt.Println('+stringLiteral(line)+')', '}'),
    entryNote:['В пакете main выполнение начинается с функции main. Импорт fmt даёт доступ к fmt.Println.',
      'Execution starts in the main function of package main. Importing fmt makes fmt.Println available.'],
    lineNote:['Функция fmt.Println печатает текст и добавляет перенос строки.',
      'The fmt.Println function prints the text and adds a newline.'],
  },
  java: {
    command:'System.out.println',
    source:program('public class Main {\n    public static void main(String[] args) {',
      line => 'System.out.println('+stringLiteral(line)+');', '    }\n}', '        '),
    entryNote:['В классе Main программа начинается с метода main. System.out обозначает стандартный поток вывода.',
      'The program starts in the main method of class Main. System.out is the standard output stream.'],
    lineNote:['Метод System.out.println печатает переданный текст и добавляет перенос строки.',
      'The System.out.println method prints the supplied text and adds a newline.'],
  },
  csharp: {
    command:'System.Console.WriteLine',
    source:program('', line => 'System.Console.WriteLine('+stringLiteral(line)+');', '', ''),
    entryNote:['В этом примере строки верхнего уровня выполняются по порядку.',
      'The top-level statements in this example run in order.'],
    lineNote:['Метод System.Console.WriteLine печатает текст и добавляет перенос строки.',
      'The System.Console.WriteLine method prints the text and adds a newline.'],
  },
};
