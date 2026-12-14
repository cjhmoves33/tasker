const THROW_MATCHERS = new Set(["toThrow", "toThrowError"]);
const ERROR_CLASS = /^([A-Z]\w*)?Error$/;

const isNot = (node) =>
  node.type === "MemberExpression" && node.property.type === "Identifier" && node.property.name === "not";

const toThrowWhat = {
  meta: {
    type: "problem",
    messages: {
      onlyClass:
        '`{{matcher}}({{name}})`는 던져진 오류의 종류만 봐서, 다른 까닭으로 난 {{name}}에도 통과한다. 무엇이 던져졌는지 본다: 도메인 거부는 `{{matcher}}(new DomainError("코드"))`, 그 밖의 오류는 문구를 문자열이나 정규식으로 준다(`{{matcher}}(/^EACCES: /)`).',
      notOnlyClass:
        "`not.{{matcher}}({{name}})`는 {{name}}가 아닌 오류가 나도 통과한다. 아무것도 던지지 않아야 하면 `not.{{matcher}}()`를 쓴다.",
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        const { callee } = node;
        if (callee.type !== "MemberExpression" || callee.property.type !== "Identifier") return;
        if (!THROW_MATCHERS.has(callee.property.name)) return;
        const [arg] = node.arguments;
        if (arg?.type !== "Identifier" || !ERROR_CLASS.test(arg.name)) return;
        context.report({
          node: arg,
          messageId: isNot(callee.object) ? "notOnlyClass" : "onlyClass",
          data: { matcher: callee.property.name, name: arg.name },
        });
      },
    };
  },
};

export default { meta: { name: "tasker" }, rules: { "to-throw-what": toThrowWhat } };
