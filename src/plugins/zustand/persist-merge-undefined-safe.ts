import { type ESTree, defineRule } from '@oxlint/plugins';

import { type NodeWithParent, findEnclosingFunction } from '../shared/ast.ts';

function isPersistCall(node: ESTree.Node | undefined): boolean {
  if (!node || node.type !== 'CallExpression') {
    return false;
  }

  const { callee } = node;

  if (callee.type === 'Identifier') {
    return callee.name === 'persist';
  }

  return (
    callee.type === 'MemberExpression' &&
    !callee.computed &&
    callee.property.type === 'Identifier' &&
    callee.property.name === 'persist'
  );
}

function firstParamOfPersistCallback(fn: ESTree.Node): string | null {
  const prop = (fn as NodeWithParent).parent;

  if (
    prop?.type !== 'Property' ||
    prop.key?.type !== 'Identifier' ||
    (prop.key.name !== 'merge' && prop.key.name !== 'migrate')
  ) {
    return null;
  }

  let container = (prop as NodeWithParent).parent;

  if (container?.type !== 'ObjectExpression') {
    return null;
  }

  container = (container as NodeWithParent).parent;

  while (
    container &&
    (container.type === 'TSAsExpression' ||
      container.type === 'TSSatisfiesExpression' ||
      container.type === 'ParenthesizedExpression')
  ) {
    container = (container as NodeWithParent).parent;
  }

  if (!isPersistCall(container)) {
    return null;
  }

  const param = (fn as ESTree.ArrowFunctionExpression).params?.[0];

  return param?.type === 'Identifier' ? param.name : null;
}

function isNullishNode(node: ESTree.Node): boolean {
  return (node.type === 'Literal' && node.value === null) || (node.type === 'Identifier' && node.name === 'undefined');
}

function isIdent(node: ESTree.Node, name: string): boolean {
  return node.type === 'Identifier' && node.name === name;
}

function isAbsenceGuardExpr(expr: ESTree.Node, name: string): boolean {
  if (expr.type === 'UnaryExpression' && expr.operator === '!' && isIdent(expr.argument, name)) {
    return true;
  }

  if (expr.type === 'BinaryExpression' && (expr.operator === '==' || expr.operator === '===')) {
    if (
      (isIdent(expr.left, name) && isNullishNode(expr.right)) ||
      (isIdent(expr.right, name) && isNullishNode(expr.left))
    ) {
      return true;
    }
  }

  if (
    expr.type === 'BinaryExpression' &&
    (expr.operator === '!=' || expr.operator === '!==') &&
    expr.left.type === 'UnaryExpression' &&
    expr.left.operator === 'typeof' &&
    isIdent(expr.left.argument, name) &&
    expr.right.type === 'Literal' &&
    expr.right.value === 'object'
  ) {
    return true;
  }

  if (expr.type === 'LogicalExpression' && expr.operator === '||') {
    return isAbsenceGuardExpr(expr.left, name) || isAbsenceGuardExpr(expr.right, name);
  }

  return false;
}

function isPresenceGuardExpr(expr: ESTree.Node, name: string): boolean {
  if (isIdent(expr, name)) {
    return true;
  }

  if (expr.type === 'BinaryExpression' && (expr.operator === '!=' || expr.operator === '!==')) {
    if (
      (isIdent(expr.left, name) && isNullishNode(expr.right)) ||
      (isIdent(expr.right, name) && isNullishNode(expr.left))
    ) {
      return true;
    }
  }

  if (
    expr.type === 'BinaryExpression' &&
    (expr.operator === '==' || expr.operator === '===') &&
    expr.left.type === 'UnaryExpression' &&
    expr.left.operator === 'typeof' &&
    isIdent(expr.left.argument, name) &&
    expr.right.type === 'Literal' &&
    expr.right.value === 'object'
  ) {
    return true;
  }

  if (expr.type === 'LogicalExpression' && expr.operator === '&&') {
    return isPresenceGuardExpr(expr.left, name) || isPresenceGuardExpr(expr.right, name);
  }

  return false;
}

function terminatesControlFlow(stmt: ESTree.Statement): boolean {
  if (stmt.type === 'ReturnStatement' || stmt.type === 'ThrowStatement') {
    return true;
  }

  if (stmt.type === 'BlockStatement' && stmt.body.length > 0) {
    const last = stmt.body[stmt.body.length - 1];

    return last !== undefined && terminatesControlFlow(last);
  }

  return false;
}

function hasPriorEarlyExitGuard(fn: ESTree.Node, name: string, memberNode: ESTree.MemberExpression): boolean {
  const body = (fn as ESTree.ArrowFunctionExpression).body;

  if (body?.type !== 'BlockStatement') {
    return false;
  }

  const targetStart = memberNode.range?.[0];

  for (const stmt of body.body) {
    if (targetStart !== undefined && stmt.range?.[1] !== undefined && stmt.range[1] > targetStart) {
      break;
    }

    if (stmt.type === 'IfStatement' && isAbsenceGuardExpr(stmt.test, name) && terminatesControlFlow(stmt.consequent)) {
      return true;
    }
  }

  return false;
}

function isGuardedByEnclosingBranch(fn: ESTree.Node, name: string, memberNode: ESTree.MemberExpression): boolean {
  let child: ESTree.Node = memberNode;
  let parent = (memberNode as NodeWithParent).parent;

  while (parent && parent !== fn) {
    if (parent.type === 'LogicalExpression' && parent.operator === '&&' && parent.right === child) {
      if (isPresenceGuardExpr(parent.left, name)) {
        return true;
      }
    }

    if (parent.type === 'ConditionalExpression' && parent.consequent === child) {
      if (isPresenceGuardExpr(parent.test, name)) {
        return true;
      }
    }

    if (parent.type === 'ConditionalExpression' && parent.alternate === child) {
      if (isAbsenceGuardExpr(parent.test, name)) {
        return true;
      }
    }

    if (parent.type === 'IfStatement' && parent.consequent === child && isPresenceGuardExpr(parent.test, name)) {
      return true;
    }

    if (parent.type === 'IfStatement' && parent.alternate === child && isAbsenceGuardExpr(parent.test, name)) {
      return true;
    }

    child = parent;
    parent = (parent as NodeWithParent).parent;
  }

  return false;
}

export const persistMergeUndefinedSafeRule = defineRule({
  meta: {
    type: 'problem',
    docs: {
      description:
        'persist merge/migrate callbacks run with persistedState === undefined on empty storage — member access must be optional or guarded.',
    },
  },
  createOnce(context) {
    function checkMember(node: ESTree.MemberExpression): void {
      if (node.optional === true) {
        return;
      }

      const object = node.object;
      let name: string | null = null;

      if (object.type === 'Identifier') {
        name = object.name;
      } else if (object.type === 'TSAsExpression' && object.expression.type === 'Identifier') {
        name = object.expression.name;
      }

      if (!name) {
        return;
      }

      const enclosingFn = findEnclosingFunction(node);

      if (!enclosingFn || firstParamOfPersistCallback(enclosingFn) !== name) {
        return;
      }

      if (hasPriorEarlyExitGuard(enclosingFn, name, node) || isGuardedByEnclosingBranch(enclosingFn, name, node)) {
        return;
      }

      context.report({
        node,
        message:
          'persist merge/migrate may run with persistedState === undefined (zustand v5 hydrates empty storage through merge) — access it optionally (`?.`) or guard it.',
      });
    }

    return {
      MemberExpression: checkMember,
    };
  },
});
