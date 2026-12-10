import { SubscriptionInactiveError, UnauthorizedError } from "@/lib/tenant";

export const PERMISSION_DENIED = "You do not have permission to do that.";
export const SUBSCRIPTION_INACTIVE =
  "Your studio's subscription is inactive. Renew it from Billing to make changes.";

export type ActionResult<T = unknown> =
  | { ok: true; data?: T }
  | { ok: false; error: string };

export type Result<T extends object = object> =
  | ({ ok: true } & T)
  | { ok: false; error: string };

export const failure = (error: string) => ({ ok: false as const, error });

export async function run<T extends object>(
  fallbackMessage: string,
  fn: () => Promise<Result<T>>
): Promise<Result<T>> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof UnauthorizedError) return failure(PERMISSION_DENIED);
    if (e instanceof SubscriptionInactiveError) {
      return failure(SUBSCRIPTION_INACTIVE);
    }
    console.error(fallbackMessage, e);
    return failure(fallbackMessage);
  }
}
