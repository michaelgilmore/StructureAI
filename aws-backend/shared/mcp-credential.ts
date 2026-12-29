import { createHash } from 'node:crypto';
import { GetCommand } from '@aws-sdk/lib-dynamodb';
import { ddb, TABLE_NAME } from './dynamo';

/**
 * Lets more than one person use the MCP connector (see
 * ../lambdas/mcp-server/index.ts) without building a full OAuth flow:
 * each person gets their own personal access token, which they paste into
 * their own Claude "Add custom connector" dialog as the value of an
 * `Authorization: Bearer <token>` request header. The server never stores
 * the token itself, only its SHA-256 hash — a leaked DynamoDB item can't be
 * used to forge a working token — so there is deliberately no
 * createCredential()/listCredentials() helper here either; minting one is
 * a manual one-off (see below), not something this backend needs an admin
 * UI for, same reasoning as auth-stack.ts's doc comment on
 * admin-create-user for a new Cognito account.
 *
 * A credential item is intentionally NOT nested under the user's own
 * `USER#<id>` partition (see dynamo.ts's userKey) — looking one up starts
 * from the token, not the user, so it gets its own flat partition keyed on
 * the token's hash instead.
 *
 * To mint a token for yourself (or someone else) after deploying:
 *
 *   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
 *
 * take that value's sha256 hex digest:
 *
 *   node -e "console.log(require('crypto').createHash('sha256').update('<token>').digest('hex'))"
 *
 * find the userId (Cognito `sub`) to map it to:
 *
 *   aws cognito-idp list-users --user-pool-id <UserPoolId output> --query "Users[].Attributes"
 *
 * then write the credential row:
 *
 *   aws dynamodb put-item --table-name TodoAi --item '{
 *     "PK": {"S": "MCPCRED#<sha256 hex digest>"},
 *     "SK": {"S": "MCPCRED"},
 *     "userId": {"S": "<their Cognito sub>"},
 *     "label": {"S": "<e.g. Mike - personal, or a friend's name>"},
 *     "createdAt": {"S": "<ISO timestamp, e.g. from `date -u +%Y-%m-%dT%H:%M:%SZ`>"}
 *   }'
 *
 * Give the person the plain token (not the hash) — that's the one piece
 * they paste into Claude. To revoke it later, delete the same item:
 *
 *   aws dynamodb delete-item --table-name TodoAi --key '{
 *     "PK": {"S": "MCPCRED#<sha256 hex digest>"}, "SK": {"S": "MCPCRED"}
 *   }'
 */
export function credentialKey(tokenHash: string): { PK: string; SK: string } {
  return { PK: `MCPCRED#${tokenHash}`, SK: 'MCPCRED' };
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** Returns the userId (Cognito `sub`) this token is mapped to, or null if the token is unrecognized. */
export async function resolveUserIdForToken(token: string): Promise<string | null> {
  const result = await ddb.send(new GetCommand({ TableName: TABLE_NAME, Key: credentialKey(hashToken(token)) }));
  const userId = result.Item?.userId;
  return typeof userId === 'string' ? userId : null;
}
