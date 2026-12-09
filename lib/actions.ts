"use server";

import { revalidatePath } from "next/cache";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import {
  EventStatus,
  InvoiceStatus,
  PaymentType,
  Plan,
  Prisma,
  Role,
} from "@prisma/client";
import { paymentMethods } from "@/lib/constants";
import { formatBDTWithDecimals } from "@/lib/currency";
import { sendInvoiceNotificationEmail } from "@/lib/email";
import { clearFailures, isRateLimited, recordFailure } from "@/lib/rate-limit";
import {
  SubscriptionInactiveError,
  UnauthorizedError,
  requireAdmin,
  requireStaff,
  requireUser,
} from "@/lib/tenant";
import { ADMIN_ROLES, ASSIGNABLE_ROLES } from "@/lib/roles";
import { PLANS } from "@/lib/subscription";
import { startPlanChange } from "@/lib/billing/service";

const BCRYPT_ROUNDS = 10;

const PERMISSION_DENIED = "You do not have permission to do that.";
const SUBSCRIPTION_INACTIVE =
  "Your studio's subscription is inactive. Renew it from Billing to make changes.";

export type ActionResult<T = unknown> =
  | { ok: true; data?: T }
  | { ok: false; error: string };

export type Result<T extends object = object> =
  | ({ ok: true } & T)
  | { ok: false; error: string };

const MAX_AMOUNT = 9_999_999_999.99;
const MAX_QUANTITY = 100_000;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const failure = (error: string) => ({ ok: false as const, error });

const round2 = (n: number) => Math.round(n * 100) / 100;

const isValidDate = (value: unknown): value is string =>
  typeof value === "string" &&
  value.trim() !== "" &&
  !Number.isNaN(new Date(value).getTime());

const isMoney = (value: unknown): value is number =>
  typeof value === "number" &&
  Number.isFinite(value) &&
  value > 0 &&
  value <= MAX_AMOUNT;

const isPaymentMethod = (value: unknown): value is string =>
  typeof value === "string" && paymentMethods.includes(value);

const clean = (value: string | undefined | null): string =>
  typeof value === "string" ? value.trim() : "";

const validatePassword = (password: string): string | null => {
  if (password.length < 8) return "Password must be at least 8 characters.";
  if (password.length > 72) return "Password must be 72 characters or fewer.";
  return null;
};

async function run<T extends object>(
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

const serializable = {
  isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
} as const;

const isAssignableRole = (value: unknown): value is Role =>
  typeof value === "string" && ASSIGNABLE_ROLES.includes(value as Role);

async function seatLimitReached(
  db: Prisma.TransactionClient | typeof prisma,
  organizationId: string
) {
  const organization = await db.organization.findUnique({
    where: { id: organizationId },
    select: { plan: true },
  });
  const limit = organization ? PLANS[organization.plan].maxTeamMembers : null;
  if (limit === null) return false;
  const active = await db.user.count({
    where: { organizationId, active: true },
  });
  return active >= limit;
}

const seatLimitMessage = async (organizationId: string) => {
  const organization = await prisma.organization.findUnique({
    where: { id: organizationId },
    select: { plan: true },
  });
  const plan = organization ? PLANS[organization.plan] : null;
  return plan?.maxTeamMembers
    ? `The ${plan.name} plan allows ${plan.maxTeamMembers} active team members. Upgrade from Billing to add more.`
    : "Your plan's team member limit has been reached.";
};

export type CreateUserInput = {
  name: string;
  email: string;
  password: string;
  role: Role;
};

export async function createUser(
  input: CreateUserInput
): Promise<ActionResult<{ id: string }>> {
  try {
    const { organizationId } = await requireAdmin();

    const name = clean(input?.name);
    const email = clean(input?.email).toLowerCase();
    const password = typeof input?.password === "string" ? input.password : "";

    if (!name || !email || !password) {
      return { ok: false, error: "All fields are required." };
    }
    if (!EMAIL_PATTERN.test(email)) {
      return { ok: false, error: "Enter a valid email address." };
    }
    if (!isAssignableRole(input.role)) {
      return { ok: false, error: "Select a valid role." };
    }
    if (password.length < 8) {
      return { ok: false, error: "Password must be at least 8 characters." };
    }
    if (password.length > 72) {
      return { ok: false, error: "Password must be 72 characters or fewer." };
    }

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return { ok: false, error: "A user with this email already exists." };
    }

    if (await seatLimitReached(prisma, organizationId)) {
      return { ok: false, error: await seatLimitMessage(organizationId) };
    }

    const hashed = await bcrypt.hash(password, BCRYPT_ROUNDS);

    const user = await prisma.user.create({
      data: {
        name,
        email,
        password: hashed,
        role: input.role,
        organizationId,
      },
      select: { id: true },
    });

    revalidatePath("/admin/users");
    revalidatePath("/admin/events");
    return { ok: true, data: { id: user.id } };
  } catch (e) {
    if (e instanceof UnauthorizedError) {
      return { ok: false, error: PERMISSION_DENIED };
    }
    if (e instanceof SubscriptionInactiveError) {
      return { ok: false, error: SUBSCRIPTION_INACTIVE };
    }
    if (
      e instanceof Prisma.PrismaClientKnownRequestError &&
      e.code === "P2002"
    ) {
      return { ok: false, error: "A user with this email already exists." };
    }
    console.error("Failed to create user", e);
    return { ok: false, error: "Failed to create user." };
  }
}

export async function changePassword(input: {
  currentPassword: string;
  newPassword: string;
}): Promise<Result> {
  return run("Failed to change password.", async () => {
    const { userId } = await requireUser();
    const limitKey = `password-change:${userId}`;

    if (isRateLimited(limitKey)) {
      return failure("Too many incorrect attempts. Try again in 15 minutes.");
    }

    const currentPassword =
      typeof input?.currentPassword === "string" ? input.currentPassword : "";
    const newPassword =
      typeof input?.newPassword === "string" ? input.newPassword : "";

    if (!currentPassword) return failure("Enter your current password.");
    const problem = validatePassword(newPassword);
    if (problem) return failure(problem);
    if (newPassword === currentPassword) {
      return failure("Choose a password different from your current one.");
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { password: true, active: true },
    });
    if (!user?.password || !user.active) {
      return failure("This account cannot change its password.");
    }

    const matches = await bcrypt.compare(currentPassword, user.password);
    if (!matches) {
      recordFailure(limitKey);
      return failure("Current password is incorrect.");
    }
    clearFailures(limitKey);

    await prisma.user.update({
      where: { id: userId },
      data: {
        password: await bcrypt.hash(newPassword, BCRYPT_ROUNDS),
        passwordChangedAt: new Date(),
      },
    });

    return { ok: true };
  });
}

async function hasOtherActiveAdmin(
  tx: Prisma.TransactionClient,
  organizationId: string,
  excludeId: string
) {
  const count = await tx.user.count({
    where: {
      organizationId,
      role: { in: [...ADMIN_ROLES] },
      active: true,
      id: { not: excludeId },
    },
  });
  return count > 0;
}

const isAdminTarget = (role: Role) => ADMIN_ROLES.includes(role);

function revalidateUserPages() {
  revalidatePath("/admin/users");
  revalidatePath("/admin/photographers");
  revalidatePath("/admin/events");
  revalidatePath("/admin/finances");
}

export type UpdateUserInput = { id: string; name: string; role: Role };

export async function updateUser(input: UpdateUserInput): Promise<Result> {
  return run("Failed to update user.", async () => {
    const actor = await requireAdmin();
    const { organizationId } = actor;

    const name = clean(input?.name);
    if (typeof input?.id !== "string" || !input.id) {
      return failure("User not found.");
    }
    if (!name) return failure("Name is required.");
    if (!Object.values(Role).includes(input.role)) {
      return failure("Select a valid role.");
    }

    const outcome = await prisma.$transaction(async (tx) => {
      const target = await tx.user.findFirst({
        where: { id: input.id, organizationId },
        select: { role: true, active: true },
      });
      if (!target) return failure("User not found.");
      if (target.role === Role.SUPER_ADMIN && actor.role !== Role.SUPER_ADMIN) {
        return failure("Platform administrators cannot be edited here.");
      }

      if (target.role !== input.role) {
        if (!isAssignableRole(input.role)) {
          return failure("Select a valid role.");
        }
        if (input.id === actor.userId) {
          return failure("You cannot change your own role.");
        }
        if (
          isAdminTarget(target.role) &&
          !isAdminTarget(input.role) &&
          target.active &&
          !(await hasOtherActiveAdmin(tx, organizationId, input.id))
        ) {
          return failure("At least one active admin is required.");
        }
      }

      await tx.user.update({
        where: { id: input.id, organizationId },
        data: { name, role: input.role },
      });
      return { ok: true as const };
    }, serializable);

    if (outcome.ok) revalidateUserPages();
    return outcome;
  });
}

export async function setUserActive(
  id: string,
  active: boolean
): Promise<Result> {
  return run("Failed to update account status.", async () => {
    const actor = await requireAdmin();
    const { organizationId } = actor;

    if (typeof id !== "string" || !id || typeof active !== "boolean") {
      return failure("User not found.");
    }
    if (id === actor.userId) {
      return failure("You cannot deactivate your own account.");
    }

    const outcome = await prisma.$transaction(async (tx) => {
      const target = await tx.user.findFirst({
        where: { id, organizationId },
        select: { role: true, active: true },
      });
      if (!target) return failure("User not found.");
      if (target.role === Role.SUPER_ADMIN && actor.role !== Role.SUPER_ADMIN) {
        return failure("Platform administrators cannot be edited here.");
      }

      if (
        !active &&
        isAdminTarget(target.role) &&
        target.active &&
        !(await hasOtherActiveAdmin(tx, organizationId, id))
      ) {
        return failure("At least one active admin is required.");
      }

      if (active && !target.active && (await seatLimitReached(tx, organizationId))) {
        return failure(
          "Your plan's team member limit has been reached. Upgrade from Billing to reactivate this account."
        );
      }

      await tx.user.update({ where: { id, organizationId }, data: { active } });
      return { ok: true as const };
    }, serializable);

    if (outcome.ok) revalidateUserPages();
    return outcome;
  });
}

export async function resetUserPassword(
  id: string,
  newPassword: string
): Promise<Result> {
  return run("Failed to reset password.", async () => {
    const actor = await requireAdmin();
    const { organizationId } = actor;

    if (typeof id !== "string" || !id) return failure("User not found.");
    if (id === actor.userId) {
      return failure("Use Account settings to change your own password.");
    }
    const problem = validatePassword(
      typeof newPassword === "string" ? newPassword : ""
    );
    if (problem) return failure(problem);

    const target = await prisma.user.findFirst({
      where: { id, organizationId },
      select: { email: true, role: true },
    });
    if (!target) return failure("User not found.");
    if (target.role === Role.SUPER_ADMIN && actor.role !== Role.SUPER_ADMIN) {
      return failure("Platform administrators cannot be edited here.");
    }

    await prisma.user.update({
      where: { id, organizationId },
      data: {
        password: await bcrypt.hash(newPassword, BCRYPT_ROUNDS),
        passwordChangedAt: new Date(),
      },
    });
    clearFailures(target.email);

    revalidatePath("/admin/users");
    return { ok: true };
  });
}

export type CreateEventInput = {
  title: string;
  date: string;
  time?: string;
  location: string;
  eventType?: string;
  clientName: string;
  clientPhone?: string;
  clientEmail?: string;
  photographerId?: string;
  status?: EventStatus;
};

async function photographerExists(organizationId: string, id: string) {
  const found = await prisma.user.findFirst({
    where: { id, organizationId, role: Role.PHOTOGRAPHER, active: true },
    select: { id: true },
  });
  return !!found;
}

export async function createEvent(
  input: CreateEventInput
): Promise<Result<{ id: string }>> {
  return run("Failed to create event.", async () => {
    const { organizationId } = await requireStaff();

    const title = clean(input?.title);
    const location = clean(input?.location);
    const clientName = clean(input?.clientName);
    const clientEmail = clean(input?.clientEmail);
    const photographerId = clean(input?.photographerId);

    if (!title || !location || !clientName) {
      return failure("Title, location and client name are required.");
    }
    if (!isValidDate(input.date)) {
      return failure("Enter a valid event date.");
    }
    if (clientEmail && !EMAIL_PATTERN.test(clientEmail)) {
      return failure("Enter a valid client email address.");
    }
    if (input.status && !Object.values(EventStatus).includes(input.status)) {
      return failure("Invalid event status.");
    }
    if (
      photographerId &&
      !(await photographerExists(organizationId, photographerId))
    ) {
      return failure("Selected photographer was not found.");
    }

    const event = await prisma.event.create({
      data: {
        title,
        date: new Date(input.date),
        time: clean(input.time) || null,
        location,
        eventType: clean(input.eventType) || null,
        clientName,
        clientPhone: clean(input.clientPhone) || null,
        clientEmail: clientEmail || null,
        photographerId: photographerId || null,
        status: input.status ?? EventStatus.PENDING,
        organizationId,
      },
    });

    revalidatePath("/admin/events");
    revalidatePath("/admin");
    return { ok: true, id: event.id };
  });
}

export type CreateInvoiceInput = {
  customer: { name: string; phone?: string; email?: string };
  event: {
    title: string;
    date: string;
    time?: string;
    location: string;
    eventType?: string;
  };
  photographerId?: string;
  items: Array<{ description: string; quantity: number; price: number }>;
  notes?: string;
  taxRate?: number;
};

export async function createInvoice(
  input: CreateInvoiceInput
): Promise<Result<{ invoiceId: string; eventId: string }>> {
  return run("Failed to create invoice.", async () => {
    const { organizationId } = await requireStaff();

    const customerName = clean(input?.customer?.name);
    const customerEmail = clean(input?.customer?.email);
    const eventTitle = clean(input?.event?.title);
    const eventLocation = clean(input?.event?.location);
    const photographerId = clean(input?.photographerId);
    const taxRate = input?.taxRate ?? 0;

    if (!customerName) return failure("Customer name is required.");
    if (customerEmail && !EMAIL_PATTERN.test(customerEmail)) {
      return failure("Enter a valid customer email address.");
    }
    if (!eventTitle || !eventLocation) {
      return failure("Event title and location are required.");
    }
    if (!isValidDate(input.event.date)) {
      return failure("Enter a valid event date.");
    }
    if (
      typeof taxRate !== "number" ||
      !Number.isFinite(taxRate) ||
      taxRate < 0 ||
      taxRate > 100
    ) {
      return failure("Tax rate must be between 0 and 100.");
    }
    if (!Array.isArray(input.items)) {
      return failure("Add at least one line item.");
    }

    const lineItems: Array<{
      description: string;
      quantity: number;
      price: number;
      total: number;
    }> = [];
    for (const item of input.items) {
      const description = clean(item?.description);
      if (!description) continue;
      if (
        !Number.isInteger(item.quantity) ||
        item.quantity < 1 ||
        item.quantity > MAX_QUANTITY
      ) {
        return failure(
          `Quantity for "${description}" must be a whole number of at least 1.`
        );
      }
      if (
        typeof item.price !== "number" ||
        !Number.isFinite(item.price) ||
        item.price < 0 ||
        item.price > MAX_AMOUNT
      ) {
        return failure(`Price for "${description}" is not valid.`);
      }
      lineItems.push({
        description,
        quantity: item.quantity,
        price: round2(item.price),
        total: round2(item.quantity * round2(item.price)),
      });
    }

    if (lineItems.length === 0) {
      return failure("Add at least one line item.");
    }

    const subtotal = round2(lineItems.reduce((sum, i) => sum + i.total, 0));
    const tax = round2(subtotal * (taxRate / 100));
    const grandTotal = round2(subtotal + tax);

    if (grandTotal <= 0) return failure("Invoice total must be above zero.");
    if (grandTotal > MAX_AMOUNT) return failure("Invoice total is too large.");

    if (
      photographerId &&
      !(await photographerExists(organizationId, photographerId))
    ) {
      return failure("Selected photographer was not found.");
    }

    const result = await prisma.$transaction(async (tx) => {
      const event = await tx.event.create({
        data: {
          title: eventTitle,
          date: new Date(input.event.date),
          time: clean(input.event.time) || null,
          location: eventLocation,
          eventType: clean(input.event.eventType) || null,
          clientName: customerName,
          clientPhone: clean(input.customer.phone) || null,
          clientEmail: customerEmail || null,
          photographerId: photographerId || null,
          status: EventStatus.PENDING,
          organizationId,
        },
      });

      const invoice = await tx.invoice.create({
        data: {
          eventId: event.id,
          grandTotal,
          notes: clean(input.notes) || null,
          status: InvoiceStatus.UNPAID,
          organizationId,
          items: {
            create: lineItems.map((item) => ({ ...item, organizationId })),
          },
        },
      });

      return { event, invoice };
    });

    if (customerEmail) {
      try {
        await emailInvoice(organizationId, result.invoice.id);
      } catch (e) {
        console.error("Invoice email step failed", e);
      }
    }

    revalidatePath("/admin");
    revalidatePath("/admin/events");
    revalidatePath("/admin/invoices");
    return {
      ok: true,
      invoiceId: result.invoice.id,
      eventId: result.event.id,
    };
  });
}

async function emailInvoice(
  organizationId: string,
  invoiceId: string
): Promise<Result<{ delivered: boolean }>> {
  const invoice = await prisma.invoice.findFirst({
    where: { id: invoiceId, organizationId },
    include: {
      event: true,
      items: true,
      organization: {
        select: { name: true, email: true, phone: true, tagline: true },
      },
    },
  });

  if (!invoice) return failure("Invoice not found.");
  if (!invoice.event.clientEmail) {
    return failure("This invoice has no client email address.");
  }

  const outcome = await sendInvoiceNotificationEmail({
    invoiceId: invoice.id,
    clientName: invoice.event.clientName,
    clientEmail: invoice.event.clientEmail,
    eventTitle: invoice.event.title,
    eventDate: invoice.event.date,
    eventLocation: invoice.event.location,
    items: invoice.items.map((i) => ({
      description: i.description,
      quantity: i.quantity,
      price: Number(i.price),
      total: Number(i.total),
    })),
    grandTotal: Number(invoice.grandTotal),
    notes: invoice.notes,
    studio: invoice.organization,
  });

  if (outcome.sent) return { ok: true, delivered: true };
  if (outcome.reason === "not_configured") {
    return failure("Email is not configured. Set RESEND_API_KEY to enable it.");
  }
  return failure("The email could not be delivered. Please try again.");
}

export async function sendInvoiceEmail(
  invoiceId: string
): Promise<Result<{ delivered: boolean }>> {
  return run("Failed to send invoice email.", async () => {
    const { organizationId } = await requireStaff();
    if (typeof invoiceId !== "string" || !invoiceId) {
      return failure("Invoice not found.");
    }
    return emailInvoice(organizationId, invoiceId);
  });
}

export type RecordClientPaymentInput = {
  invoiceId: string;
  date: string;
  amount: number;
  method: string;
  reference?: string;
  notes?: string;
};

export async function recordClientPayment(
  input: RecordClientPaymentInput
): Promise<Result<{ id: string; invoiceMarkedPaid: boolean }>> {
  return run("Failed to record payment.", async () => {
    const { organizationId } = await requireStaff();

    if (typeof input?.invoiceId !== "string" || !input.invoiceId) {
      return failure("Select an invoice.");
    }
    if (!isMoney(input.amount)) {
      return failure("Enter a payment amount greater than zero.");
    }
    if (!isValidDate(input.date)) return failure("Enter a valid payment date.");
    if (!isPaymentMethod(input.method)) {
      return failure("Select a payment method.");
    }

    const amount = round2(input.amount);

    const outcome = await prisma.$transaction(async (tx) => {
      const invoice = await tx.invoice.findFirst({
        where: { id: input.invoiceId, organizationId },
        include: { payments: { select: { amount: true } } },
      });
      if (!invoice) return failure("Invoice not found.");

      const grandTotal = Number(invoice.grandTotal);
      const alreadyPaid = round2(
        invoice.payments.reduce((sum, p) => sum + Number(p.amount), 0)
      );
      const balance = round2(grandTotal - alreadyPaid);

      if (balance <= 0) return failure("This invoice is already fully paid.");
      if (amount > balance) {
        return failure(
          `Amount exceeds the outstanding balance of ${formatBDTWithDecimals(balance)}.`
        );
      }

      const payment = await tx.payment.create({
        data: {
          amount,
          date: new Date(input.date),
          method: input.method,
          type: PaymentType.INCOME_CLIENT,
          invoiceId: invoice.id,
          reference: clean(input.reference) || null,
          notes: clean(input.notes) || null,
          organizationId,
        },
      });

      const fullyPaid = round2(alreadyPaid + amount) >= grandTotal;
      if (fullyPaid && invoice.status !== InvoiceStatus.PAID) {
        await tx.invoice.update({
          where: { id: invoice.id, organizationId },
          data: { status: InvoiceStatus.PAID },
        });
      }

      return {
        ok: true as const,
        id: payment.id,
        invoiceMarkedPaid: fullyPaid && invoice.status !== InvoiceStatus.PAID,
      };
    }, serializable);

    if (!outcome.ok) return outcome;

    revalidatePath("/admin/finances");
    revalidatePath("/admin/invoices");
    revalidatePath("/admin");
    revalidatePath(`/admin/invoices/${input.invoiceId}`);
    return outcome;
  });
}

export type PayPhotographerInput = {
  photographerId: string;
  eventId: string;
  date: string;
  amount: number;
  method: string;
  notes?: string;
};

export async function payPhotographer(
  input: PayPhotographerInput
): Promise<Result<{ id: string }>> {
  return run("Failed to record payout.", async () => {
    const { organizationId } = await requireStaff();

    if (
      typeof input?.photographerId !== "string" ||
      !input.photographerId ||
      typeof input.eventId !== "string" ||
      !input.eventId
    ) {
      return failure("Select a photographer and an event.");
    }
    if (!isMoney(input.amount)) {
      return failure("Enter a payout amount greater than zero.");
    }
    if (!isValidDate(input.date)) return failure("Enter a valid payment date.");
    if (!isPaymentMethod(input.method)) {
      return failure("Select a payment method.");
    }

    const amount = round2(input.amount);

    const outcome = await prisma.$transaction(async (tx) => {
      const photographer = await tx.user.findFirst({
        where: {
          id: input.photographerId,
          organizationId,
          role: Role.PHOTOGRAPHER,
        },
        select: { id: true },
      });
      if (!photographer) return failure("Photographer not found.");

      const event = await tx.event.findFirst({
        where: { id: input.eventId, organizationId },
        select: {
          photographerId: true,
          status: true,
          payments: {
            where: { type: PaymentType.EXPENSE_PHOTOGRAPHER },
            select: { id: true },
          },
        },
      });

      if (!event) return failure("Event not found.");
      if (event.photographerId !== input.photographerId) {
        return failure("This photographer is not assigned to that event.");
      }
      if (event.status !== EventStatus.COMPLETED) {
        return failure("Only completed events can be paid out.");
      }
      if (event.payments.length > 0) {
        return failure("This event has already been paid out.");
      }

      const payment = await tx.payment.create({
        data: {
          amount,
          date: new Date(input.date),
          method: input.method,
          type: PaymentType.EXPENSE_PHOTOGRAPHER,
          photographerId: input.photographerId,
          eventId: input.eventId,
          notes: clean(input.notes) || null,
          organizationId,
        },
      });

      return { ok: true as const, id: payment.id };
    }, serializable);

    if (!outcome.ok) return outcome;

    revalidatePath("/admin/finances");
    revalidatePath("/admin");
    revalidatePath("/photographer");
    revalidatePath("/photographer/earnings");
    return outcome;
  });
}

export type MarkEventCompletedResult = Result<{
  payoutNeeded: boolean;
  photographerName: string | null;
  photographerId: string | null;
  eventTitle: string;
  suggestedAmount: number;
}>;

export async function markEventCompleted(
  eventId: string
): Promise<MarkEventCompletedResult> {
  return run("Failed to mark event as completed.", async () => {
    const { organizationId } = await requireStaff();

    if (typeof eventId !== "string" || !eventId) {
      return failure("Event not found.");
    }

    const existing = await prisma.event.findFirst({
      where: { id: eventId, organizationId },
      select: { status: true },
    });
    if (!existing) return failure("Event not found.");
    if (existing.status === EventStatus.CANCELED) {
      return failure("A canceled event cannot be marked as completed.");
    }

    const include = {
      photographer: { select: { id: true, name: true } },
      invoices: { select: { grandTotal: true } },
      payments: {
        where: { organizationId, type: PaymentType.EXPENSE_PHOTOGRAPHER },
        select: { id: true },
      },
    } satisfies Prisma.EventInclude;

    const event =
      existing.status === EventStatus.COMPLETED
        ? await prisma.event.findFirstOrThrow({
            where: { id: eventId, organizationId },
            include,
          })
        : await prisma.event.update({
            where: { id: eventId, organizationId },
            data: { status: EventStatus.COMPLETED },
            include,
          });

    const eventValue = event.invoices.reduce(
      (sum, inv) => sum + Number(inv.grandTotal),
      0
    );
    const alreadyPaid = event.payments.length > 0;
    const payoutNeeded = !!event.photographer && !alreadyPaid;

    revalidatePath("/admin/events");
    revalidatePath("/admin");
    revalidatePath("/photographer");

    return {
      ok: true,
      payoutNeeded,
      photographerName: event.photographer?.name ?? null,
      photographerId: event.photographer?.id ?? null,
      eventTitle: event.title,
      suggestedAmount: round2(eventValue * 0.5),
    };
  });
}

export type UpdateOrganizationInput = {
  name: string;
  tagline?: string;
  logoUrl?: string;
  address?: string;
  phone?: string;
  email?: string;
  invoiceFooter?: string;
};

const isSafeLogoUrl = (value: string) => {
  if (value.startsWith("/") && !value.startsWith("//")) return true;
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
};

const tooLong = (value: string, max: number) => value.length > max;

export async function updateOrganizationProfile(
  input: UpdateOrganizationInput
): Promise<Result> {
  return run("Failed to update studio profile.", async () => {
    const { organizationId } = await requireAdmin();

    const name = clean(input?.name);
    const tagline = clean(input?.tagline);
    const logoUrl = clean(input?.logoUrl);
    const address = clean(input?.address);
    const phone = clean(input?.phone);
    const email = clean(input?.email).toLowerCase();
    const invoiceFooter = clean(input?.invoiceFooter);

    if (!name) return failure("Studio name is required.");
    if (tooLong(name, 120)) return failure("Studio name is too long.");
    if (tooLong(tagline, 160)) return failure("Tagline is too long.");
    if (tooLong(address, 300)) return failure("Address is too long.");
    if (tooLong(phone, 40)) return failure("Phone number is too long.");
    if (tooLong(invoiceFooter, 300)) return failure("Invoice footer is too long.");
    if (tooLong(logoUrl, 500)) return failure("Logo URL is too long.");
    if (email && !EMAIL_PATTERN.test(email)) {
      return failure("Enter a valid studio email address.");
    }
    if (logoUrl && !isSafeLogoUrl(logoUrl)) {
      return failure("Logo URL must start with https:// or /.");
    }

    await prisma.organization.update({
      where: { id: organizationId },
      data: {
        name,
        tagline: tagline || null,
        logoUrl: logoUrl || null,
        address: address || null,
        phone: phone || null,
        email: email || null,
        invoiceFooter: invoiceFooter || null,
      },
    });

    revalidatePath("/settings");
    revalidatePath("/admin/invoices", "layout");
    revalidatePath("/", "layout");
    return { ok: true };
  });
}

export async function changePlan(
  plan: Plan
): Promise<Result<{ redirectUrl: string | null }>> {
  return run("Failed to change plan.", async () => {
    const { organizationId } = await requireAdmin({ allowReadOnly: true });

    if (!Object.values(Plan).includes(plan)) {
      return failure("Select a valid plan.");
    }

    const outcome = await startPlanChange(organizationId, plan);
    if (outcome.kind === "rejected") return failure(outcome.reason);

    revalidatePath("/billing");
    return {
      ok: true,
      redirectUrl: outcome.kind === "redirect" ? outcome.url : null,
    };
  });
}
