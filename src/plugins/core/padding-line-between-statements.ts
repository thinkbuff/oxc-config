import { type Context, type Node, type Ranged, type SourceCode, defineRule } from '@oxlint/plugins';

type StatementNode = Node & {
  type: string;
  parent?: StatementNode | null;
};

type StatementListParent = Node & {
  body: Node[];
};

function isStatementListParent(node: Node | null | undefined): node is StatementListParent {
  return Boolean(node && 'body' in node && Array.isArray(node.body));
}

function getPreviousSibling(node: StatementNode): Node | undefined {
  const parent = node.parent;

  if (!isStatementListParent(parent)) {
    return;
  }

  const index = parent.body.indexOf(node);

  return index > 0 ? parent.body[index - 1] : undefined;
}

function getNextSibling(node: StatementNode): Node | undefined {
  const parent = node.parent;

  if (!isStatementListParent(parent)) {
    return;
  }

  const index = parent.body.indexOf(node);

  return index >= 0 ? parent.body[index + 1] : undefined;
}

function hasBlankLine(sourceCode: SourceCode, previous: Ranged, current: Ranged): boolean {
  const text = sourceCode.text.slice(previous.range[1], current.range[0]);

  return /\r?\n[ \t]*\r?\n/.test(text);
}

function isSwitchCaseReturn(node: StatementNode): boolean {
  let parent = node.parent;

  if (parent?.type === 'BlockStatement') {
    parent = parent.parent;
  }

  return parent?.type === 'SwitchCase';
}

export const paddingLineBetweenStatementsRule = defineRule({
  meta: {
    type: 'layout',
    fixable: 'whitespace',
    docs: {
      description: 'Require blank lines before return statements (outside switch cases) and after control-flow blocks.',
    },
  },
  create(context: Context) {
    const { sourceCode } = context;
    const newline = sourceCode.text.includes('\r\n') ? '\r\n' : '\n';

    function reportMissingBlankLine(previous: Node, current: Node, message: string): void {
      if (hasBlankLine(sourceCode, previous, current)) {
        return;
      }

      const token = sourceCode.getTokenBefore(current);

      if (!token) {
        return;
      }

      context.report({
        node: current,
        message,
        fix(fixer) {
          return fixer.insertTextAfter(token, newline);
        },
      });
    }

    function checkConditionAfter(node: StatementNode): void {
      const next = getNextSibling(node) as StatementNode | undefined;

      if (!next) {
        return;
      }

      if (next.type === 'ReturnStatement' && !isSwitchCaseReturn(next)) {
        return;
      }

      reportMissingBlankLine(node, next, `Expected a blank line after ${node.type}.`);
    }

    return {
      ReturnStatement(node) {
        if (isSwitchCaseReturn(node)) {
          return;
        }

        const previous = getPreviousSibling(node);

        if (!previous) {
          return;
        }

        reportMissingBlankLine(previous, node, 'Expected a blank line before return statement.');
      },
      'IfStatement:exit': checkConditionAfter,
      'ForStatement:exit': checkConditionAfter,
      'ForInStatement:exit': checkConditionAfter,
      'ForOfStatement:exit': checkConditionAfter,
      'WhileStatement:exit': checkConditionAfter,
      'DoWhileStatement:exit': checkConditionAfter,
      'SwitchStatement:exit': checkConditionAfter,
    };
  },
});
