"use server";

import { revalidatePath } from "next/cache";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { auth } from "@/auth";
import {
  EventStatus,
  InvoiceStatus,
  PaymentType,
  Prisma,
  Role,
} from "@prisma/client";
import { paymentMethods } from "@/lib/constants";
import { formatBDTWithDecimals } from "@/lib/currency";
import { sendInvoiceNotificationEmail } from "@/lib/email";
import { clearFailures, isRateLimited, recordFailure } from "@/lib/rate-limit";

class UnauthorizedError extends Error {}

const BCRYPT_ROUNDS = 10;

async function requireUser() {
  const session = await auth();
  if (!session?.user?.id) {
    throw new UnauthorizedError("Unauthorized");
  }
  return session;
}

async function requireAdmin() {
  const session = await auth();
  if (!session?.user || session.user.role !== Role.ADMIN) {
    throw new UnauthorizedError("Unauthorized");
  }
  return session;
}

async function requireStaff() {
  const session = await auth();
  if (
    !session?.user ||
    (session.user.role !== Role.ADMIN && session.user.role !== Role.OFFICE)
  ) {
    throw new UnauthorizedError("Unauthorized");
  }
  return session;
}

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
    if (e instanceof UnauthorizedError) {
      return failure("You do not have permission to do that.");
    }
    console.error(fallbackMessage, e);
    return failure(fallbackMessage);
  }
}

const serializable = {
  isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
} as const;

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
    await requireAdmin();

    const name = clean(input?.name);
    const email = clean(input?.email).toLowerCase();
    const password = typeof input?.password === "string" ? input.password : "";

    if (!name || !email || !password) {
      return { ok: false, error: "All fields are required." };
    }
    if (!EMAIL_PATTERN.test(email)) {
      return { ok: false, error: "Enter a valid email address." };
    }
    if (!Object.values(Role).includes(input.role)) {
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

    const hashed = await bcrypt.hash(password, BCRYPT_ROUNDS);

    const user = await prisma.user.create({
      data: { name, email, password: hashed, role: input.role },
      select: { id: true },
    });

    revalidatePath("/admin/users");
    revalidatePath("/admin/events");
    return { ok: true, data: { id: user.id } };
  } catch (e) {
    if (e instanceof UnauthorizedError) {
      return { ok: false, error: "You do not have permission to do that." };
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
    const session = await requireUser();
    const userId = session.user.id;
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
  excludeId: string
) {
  const count = await tx.user.count({
    where: { role: Role.ADMIN, active: true, id: { not: excludeId } },
  });
  return count > 0;
}

function revalidateUserPages() {
  revalidatePath("/admin/users");
  revalidatePath("/admin/photographers");
  revalidatePath("/admin/events");
  revalidatePath("/admin/finances");
}

export type UpdateUserInput = { id: string; name: string; role: Role };

export async function updateUser(input: UpdateUserInput): Promise<Result> {
  return run("Failed to update user.", async () => {
    const session = await requireAdmin();

    const name = clean(input?.name);
    if (typeof input?.id !== "string" || !input.id) {
      return failure("User not found.");
    }
    if (!name) return failure("Name is required.");
    if (!Object.values(Role).includes(input.role)) {
      return failure("Select a valid role.");
    }

    const outcome = await prisma.$transaction(async (tx) => {
      const target = await tx.user.findUnique({
        where: { id: input.id },
        select: { role: true, active: true },
      });
      if (!target) return failure("User not found.");

      if (target.role !== input.role) {
        if (input.id === session.user.id) {
          return failure("You cannot change your own role.");
        }
        if (
          target.role === Role.ADMIN &&
          target.active &&
          !(await hasOtherActiveAdmin(tx, input.id))
        ) {
          return failure("At least one active admin is required.");
        }
      }

      await tx.user.update({
        where: { id: input.id },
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
    const session = await requireAdmin();

    if (typeof id !== "string" || !id || typeof active !== "boolean") {
      return failure("User not found.");
    }
    if (id === session.user.id) {
      return failure("You cannot deactivate your own account.");
    }

    const outcome = await prisma.$transaction(async (tx) => {
      const target = await tx.user.findUnique({
        where: { id },
        select: { role: true, active: true },
      });
      if (!target) return failure("User not found.");

      if (
        !active &&
        target.role === Role.ADMIN &&
        target.active &&
        !(await hasOtherActiveAdmin(tx, id))
      ) {
        return failure("At least one active admin is required.");
      }

      await tx.user.update({ where: { id }, data: { active } });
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
    const session = await requireAdmin();

    if (typeof id !== "string" || !id) return failure("User not found.");
    if (id === session.user.id) {
      return failure("Use Account settings to change your own password.");
    }
    const problem = validatePassword(
      typeof newPassword === "string" ? newPassword : ""
    );
    if (problem) return failure(problem);

    const target = await prisma.user.findUnique({
      where: { id },
      select: { email: true },
    });
    if (!target) return failure("User not found.");

    await prisma.user.update({
      where: { id },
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

async function photographerExists(id: string) {
  const found = await prisma.user.findFirst({
    where: { id, role: Role.PHOTOGRAPHER, active: true },
    select: { id: true },
  });
  return !!found;
}

export async function createEvent(
  input: CreateEventInput
): Promise<Result<{ id: string }>> {
  return run("Failed to create event.", async () => {
    await requireStaff();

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
    if (photographerId && !(await photographerExists(photographerId))) {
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
    await requireStaff();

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

    if (photographerId && !(await photographerExists(photographerId))) {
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
        },
      });

      const invoice = await tx.invoice.create({
        data: {
          eventId: event.id,
          grandTotal,
          notes: clean(input.notes) || null,
          status: InvoiceStatus.UNPAID,
          items: { create: lineItems },
        },
      });

      return { event, invoice };
    });

    if (customerEmail) {
      try {
        await emailInvoice(result.invoice.id);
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
  invoiceId: string
): Promise<Result<{ delivered: boolean }>> {
  const invoice = await prisma.invoice.findUnique({
    where: { id: invoiceId },
    include: { event: true, items: true },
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
    await requireStaff();
    if (typeof invoiceId !== "string" || !invoiceId) {
      return failure("Invoice not found.");
    }
    return emailInvoice(invoiceId);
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
    await requireStaff();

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
      const invoice = await tx.invoice.findUnique({
        where: { id: input.invoiceId },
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
        },
      });

      const fullyPaid = round2(alreadyPaid + amount) >= grandTotal;
      if (fullyPaid && invoice.status !== InvoiceStatus.PAID) {
        await tx.invoice.update({
          where: { id: invoice.id },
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
    await requireStaff();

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
      const event = await tx.event.findUnique({
        where: { id: input.eventId },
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
    await requireStaff();

    if (typeof eventId !== "string" || !eventId) {
      return failure("Event not found.");
    }

    const existing = await prisma.event.findUnique({
      where: { id: eventId },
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
        where: { type: PaymentType.EXPENSE_PHOTOGRAPHER },
        select: { id: true },
      },
    } satisfies Prisma.EventInclude;

    const event =
      existing.status === EventStatus.COMPLETED
        ? await prisma.event.findUniqueOrThrow({
            where: { id: eventId },
            include,
          })
        : await prisma.event.update({
            where: { id: eventId },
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
