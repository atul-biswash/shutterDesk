import { prisma } from "@/lib/db";
import { Role, EventStatus, PaymentType } from "@prisma/client";
import { getEventInvoiceLock } from "@/lib/gallery-server";
import { getPreviewUrl, isR2Configured } from "@/lib/storage/r2";

const num = (d: unknown): number => Number(d ?? 0);

export type EventListItem = {
  id: string;
  title: string;
  date: Date;
  time: string | null;
  location: string;
  eventType: string | null;
  clientName: string;
  status: EventStatus;
  photographer: { id: string; name: string | null } | null;
  amount: number;
};

export async function getAllEvents(
  organizationId: string
): Promise<EventListItem[]> {
  const events = await prisma.event.findMany({
    where: { organizationId },
    include: {
      photographer: { select: { id: true, name: true } },
      invoices: { select: { grandTotal: true } },
    },
    orderBy: { date: "desc" },
  });

  return events.map((e) => ({
    id: e.id,
    title: e.title,
    date: e.date,
    time: e.time,
    location: e.location,
    eventType: e.eventType,
    clientName: e.clientName,
    status: e.status,
    photographer: e.photographer,
    amount: e.invoices.reduce((sum, inv) => sum + num(inv.grandTotal), 0),
  }));
}

export async function getUpcomingEvents(organizationId: string, limit = 4) {
  const events = await prisma.event.findMany({
    where: { organizationId, date: { gte: new Date() }, status: EventStatus.PENDING },
    include: { photographer: { select: { id: true, name: true } } },
    orderBy: { date: "asc" },
    take: limit,
  });
  return events;
}

export async function getEventsForPhotographer(
  organizationId: string,
  photographerId: string
) {
  const now = new Date();

  const [upcoming, past] = await Promise.all([
    prisma.event.findMany({
      where: {
        organizationId,
        photographerId,
        date: { gte: now },
        status: { in: [EventStatus.PENDING] },
      },
      orderBy: { date: "asc" },
    }),
    prisma.event.findMany({
      where: {
        organizationId,
        photographerId,
        OR: [{ date: { lt: now } }, { status: EventStatus.COMPLETED }],
      },
      include: {
        payments: {
          where: { organizationId, type: PaymentType.EXPENSE_PHOTOGRAPHER, photographerId },
          select: { amount: true, date: true },
        },
        invoices: { select: { grandTotal: true } },
      },
      orderBy: { date: "desc" },
      take: 12,
    }),
  ]);

  return {
    upcoming,
    past: past.map((e) => {
      const payout = e.payments[0];
      const eventValue = e.invoices.reduce((s, i) => s + num(i.grandTotal), 0);
      const photographerCut = payout
        ? num(payout.amount)
        : Math.round(eventValue * 0.5 * 100) / 100;
      return {
        id: e.id,
        title: e.title,
        date: e.date,
        clientName: e.clientName,
        eventType: e.eventType,
        amount: photographerCut,
        paymentStatus: payout
          ? "paid"
          : eventValue > 0
            ? "pending"
            : "awaiting",
        payoutDate: payout?.date ?? null,
      };
    }),
  };
}

export async function getPhotographerEarnings(
  organizationId: string,
  photographerId: string
) {
  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const startOfYear = new Date(now.getFullYear(), 0, 1);

  const [thisMonth, ytd, completedCount, eventsThisMonth, pendingPayouts] = await Promise.all([
    prisma.payment.aggregate({
      where: {
        organizationId,
        photographerId,
        type: PaymentType.EXPENSE_PHOTOGRAPHER,
        date: { gte: startOfMonth },
      },
      _sum: { amount: true },
    }),
    prisma.payment.aggregate({
      where: {
        organizationId,
        photographerId,
        type: PaymentType.EXPENSE_PHOTOGRAPHER,
        date: { gte: startOfYear },
      },
      _sum: { amount: true },
    }),
    prisma.event.count({
      where: { organizationId, photographerId, status: EventStatus.COMPLETED },
    }),
    prisma.event.count({
      where: { organizationId, photographerId, date: { gte: startOfMonth } },
    }),
    prisma.event.findMany({
      where: {
        organizationId,
        photographerId,
        status: EventStatus.COMPLETED,
        payments: {
          none: { photographerId, type: PaymentType.EXPENSE_PHOTOGRAPHER },
        },
      },
      include: { invoices: { select: { grandTotal: true } } },
    }),
  ]);

  const pendingTotal = pendingPayouts.reduce((sum, e) => {
    const eventValue = e.invoices.reduce((s, i) => s + num(i.grandTotal), 0);
    return sum + Math.round(eventValue * 0.5 * 100) / 100;
  }, 0);

  return {
    thisMonth: num(thisMonth._sum.amount),
    yearToDate: num(ytd._sum.amount),
    pendingPayouts: pendingTotal,
    eventsThisMonth,
    totalEvents: completedCount,
    completionRate: 100,
  };
}

export async function getAllPhotographers(
  organizationId: string,
  options: { includeInactive?: boolean } = {}
) {
  const list = await prisma.user.findMany({
    where: {
      organizationId,
      role: Role.PHOTOGRAPHER,
      ...(options.includeInactive ? {} : { active: true }),
    },
    select: { id: true, name: true, email: true },
    orderBy: { name: "asc" },
  });
  return list.map((p) => ({
    id: p.id,
    name: p.name ?? p.email.split("@")[0],
    email: p.email,
  }));
}

export async function getAllUsers(organizationId: string) {
  const users = await prisma.user.findMany({
    where: { organizationId },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      active: true,
      createdAt: true,
      _count: {
        select: { assignedEvents: true },
      },
    },
    orderBy: { createdAt: "desc" },
  });
  return users.map((u) => ({
    id: u.id,
    name: u.name ?? u.email.split("@")[0],
    email: u.email,
    role: u.role,
    active: u.active,
    createdAt: u.createdAt,
    assignedEventCount: u._count.assignedEvents,
  }));
}

export async function getDashboardStatsForPeriod(
  organizationId: string,
  year: number,
  month: number
) {
  const startOfPeriod = new Date(year, month, 1);
  const endOfPeriod = new Date(year, month + 1, 0, 23, 59, 59, 999);
  const startOfPrevPeriod = new Date(year, month - 1, 1);
  const endOfPrevPeriod = new Date(year, month, 0, 23, 59, 59, 999);

  const [
    completedAll,
    completedThisPeriod,
    completedLastPeriod,
    contractsThisPeriod,
    contractsLastPeriod,
    incomeThisPeriod,
    incomeLastPeriod,
    expensesThisPeriod,
    expensesLastPeriod,
  ] = await Promise.all([
    prisma.event.count({
      where: { organizationId, status: EventStatus.COMPLETED },
    }),
    prisma.event.count({
      where: {
        organizationId,
        status: EventStatus.COMPLETED,
        updatedAt: { gte: startOfPeriod, lte: endOfPeriod },
      },
    }),
    prisma.event.count({
      where: {
        organizationId,
        status: EventStatus.COMPLETED,
        updatedAt: { gte: startOfPrevPeriod, lte: endOfPrevPeriod },
      },
    }),
    prisma.invoice.count({
      where: { organizationId, createdAt: { gte: startOfPeriod, lte: endOfPeriod } },
    }),
    prisma.invoice.count({
      where: { organizationId, createdAt: { gte: startOfPrevPeriod, lte: endOfPrevPeriod } },
    }),
    prisma.payment.aggregate({
      where: {
        organizationId,
        type: PaymentType.INCOME_CLIENT,
        date: { gte: startOfPeriod, lte: endOfPeriod },
      },
      _sum: { amount: true },
    }),
    prisma.payment.aggregate({
      where: {
        organizationId,
        type: PaymentType.INCOME_CLIENT,
        date: { gte: startOfPrevPeriod, lte: endOfPrevPeriod },
      },
      _sum: { amount: true },
    }),
    prisma.payment.aggregate({
      where: {
        organizationId,
        type: PaymentType.EXPENSE_PHOTOGRAPHER,
        date: { gte: startOfPeriod, lte: endOfPeriod },
      },
      _sum: { amount: true },
    }),
    prisma.payment.aggregate({
      where: {
        organizationId,
        type: PaymentType.EXPENSE_PHOTOGRAPHER,
        date: { gte: startOfPrevPeriod, lte: endOfPrevPeriod },
      },
      _sum: { amount: true },
    }),
  ]);

  const incomeNow = num(incomeThisPeriod._sum.amount);
  const incomeBefore = num(incomeLastPeriod._sum.amount);
  const expensesNow = num(expensesThisPeriod._sum.amount);
  const expensesBefore = num(expensesLastPeriod._sum.amount);

  const pctChange = (now: number, before: number) => {
    if (before === 0) return now > 0 ? 100 : 0;
    return ((now - before) / before) * 100;
  };

  return {
    completedEvents: {
      value: completedThisPeriod,
      total: completedAll,
      change: pctChange(completedThisPeriod, completedLastPeriod),
    },
    newContracts: {
      value: contractsThisPeriod,
      change: contractsThisPeriod - contractsLastPeriod,
    },
    totalIncome: {
      value: incomeNow,
      change: pctChange(incomeNow, incomeBefore),
    },
    totalExpenses: {
      value: expensesNow,
      change: pctChange(expensesNow, expensesBefore),
    },
    netProfit: {
      value: incomeNow - expensesNow,
      change: pctChange(incomeNow - expensesNow, incomeBefore - expensesBefore),
    },
  };
}

export async function getRecentActivityForPeriod(
  organizationId: string,
  year: number,
  month: number,
  limit = 7
) {
  const startOfPeriod = new Date(year, month, 1);
  const endOfPeriod = new Date(year, month + 1, 0, 23, 59, 59, 999);

  const payments = await prisma.payment.findMany({
    where: { organizationId, date: { gte: startOfPeriod, lte: endOfPeriod } },
    include: {
      invoice: {
        include: { event: { select: { title: true, clientName: true } } },
      },
      event: { select: { title: true, clientName: true } },
      photographer: { select: { name: true } },
    },
    orderBy: { date: "desc" },
    take: limit,
  });

  return payments.map((p) => {
    const isIncome = p.type === PaymentType.INCOME_CLIENT;
    const description = isIncome ? "Payment received" : "Photographer paid";
    const reference = isIncome
      ? p.invoice?.event?.clientName ?? "Client"
      : p.photographer?.name ?? "Photographer";
    return {
      id: p.id,
      type: p.type,
      description,
      reference,
      amount: num(p.amount),
      date: p.date,
      invoiceId: p.invoiceId,
      isIncome,
    };
  });
}

export async function getUpcomingEventsForPeriod(
  organizationId: string,
  year: number,
  month: number
) {
  const startOfPeriod = new Date(year, month, 1);
  const endOfPeriod = new Date(year, month + 1, 0, 23, 59, 59, 999);

  const events = await prisma.event.findMany({
    where: {
      organizationId,
      date: { gte: startOfPeriod, lte: endOfPeriod },
      status: EventStatus.PENDING,
    },
    include: { photographer: { select: { id: true, name: true } } },
    orderBy: { date: "asc" },
    take: 4,
  });
  return events;
}

export async function getInvoiceById(organizationId: string, id: string) {
  const invoice = await prisma.invoice.findFirst({
    where: { organizationId, id },
    include: {
      event: {
        include: { photographer: { select: { id: true, name: true } } },
      },
      items: true,
      payments: true,
    },
  });

  if (!invoice) return null;

  return {
    id: invoice.id,
    grandTotal: num(invoice.grandTotal),
    status: invoice.status,
    notes: invoice.notes,
    createdAt: invoice.createdAt,
    event: invoice.event,
    items: invoice.items.map((i) => ({
      id: i.id,
      description: i.description,
      quantity: i.quantity,
      price: num(i.price),
      total: num(i.total),
    })),
    paidAmount: invoice.payments.reduce((s, p) => s + num(p.amount), 0),
  };
}

export async function getClientPayments(organizationId: string) {
  const payments = await prisma.payment.findMany({
    where: { organizationId, type: PaymentType.INCOME_CLIENT },
    include: {
      invoice: {
        include: { event: { select: { clientName: true, title: true } } },
      },
    },
    orderBy: { date: "desc" },
  });

  return payments.map((p) => ({
    id: p.id,
    date: p.date,
    client: p.invoice?.event?.clientName ?? "Unknown",
    invoiceId: p.invoiceId,
    amount: num(p.amount),
    method: p.method,
    reference: p.reference ?? "—",
  }));
}

export async function getPhotographerPayments(organizationId: string) {
  const payments = await prisma.payment.findMany({
    where: { organizationId, type: PaymentType.EXPENSE_PHOTOGRAPHER },
    include: {
      photographer: { select: { id: true, name: true } },
      event: { select: { id: true, title: true } },
    },
    orderBy: { date: "desc" },
  });

  return payments.map((p) => ({
    id: p.id,
    date: p.date,
    photographerName: p.photographer?.name ?? "Unknown",
    photographerId: p.photographerId,
    eventTitle: p.event?.title ?? "—",
    eventId: p.eventId,
    amount: num(p.amount),
    method: p.method,
  }));
}

export async function getOpenInvoices(organizationId: string) {
  const invoices = await prisma.invoice.findMany({
    where: { organizationId },
    include: {
      event: { select: { clientName: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  return invoices.map((i) => ({
    id: i.id,
    client: i.event.clientName,
    amount: num(i.grandTotal),
    status: i.status,
  }));
}

export async function getAllInvoices(organizationId: string) {
  const invoices = await prisma.invoice.findMany({
    where: { organizationId },
    include: {
      event: {
        select: {
          id: true,
          title: true,
          clientName: true,
          date: true,
          eventType: true,
          photographer: { select: { id: true, name: true } },
        },
      },
      payments: { select: { amount: true } },
      _count: { select: { items: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return invoices.map((i) => {
    const paid = i.payments.reduce((s, p) => s + num(p.amount), 0);
    const total = num(i.grandTotal);
    return {
      id: i.id,
      createdAt: i.createdAt,
      grandTotal: total,
      paidAmount: paid,
      balance: Math.max(0, total - paid),
      status: i.status,
      itemCount: i._count.items,
      event: {
        id: i.event.id,
        title: i.event.title,
        clientName: i.event.clientName,
        date: i.event.date,
        eventType: i.event.eventType,
        photographer: i.event.photographer,
      },
    };
  });
}

export async function getPhotographerCompletedEvents(
  organizationId: string,
  photographerId: string
) {
  const events = await prisma.event.findMany({
    where: { organizationId, photographerId, status: EventStatus.COMPLETED },
    select: { id: true, title: true, date: true },
    orderBy: { date: "desc" },
  });
  return events.map((e) => ({ ...e, date: e.date }));
}

export async function getPhotographerRoster(organizationId: string) {
  const photographers = await prisma.user.findMany({
    where: { organizationId, role: Role.PHOTOGRAPHER },
    include: {
      assignedEvents: {
        select: {
          id: true,
          status: true,
          date: true,
          invoices: { select: { grandTotal: true } },
        },
      },
      payouts: {
        where: { organizationId, type: PaymentType.EXPENSE_PHOTOGRAPHER },
        select: { amount: true },
      },
    },
    orderBy: { name: "asc" },
  });

  const now = new Date();

  return photographers.map((p) => {
    const totalEvents = p.assignedEvents.length;
    const completedCount = p.assignedEvents.filter(
      (e) => e.status === EventStatus.COMPLETED
    ).length;
    const upcomingCount = p.assignedEvents.filter(
      (e) => e.status === EventStatus.PENDING && e.date >= now
    ).length;
    const totalEarned = p.payouts.reduce((s, p) => s + num(p.amount), 0);

    return {
      id: p.id,
      name: p.name ?? p.email.split("@")[0],
      email: p.email,
      createdAt: p.createdAt,
      totalEvents,
      completedCount,
      upcomingCount,
      totalEarned,
    };
  });
}

export async function getPhotographerSchedule(
  organizationId: string,
  photographerId: string
) {
  const now = new Date();

  const events = await prisma.event.findMany({
    where: {
      organizationId,
      photographerId,
      date: { gte: now },
    },
    orderBy: { date: "asc" },
  });

  return events;
}

export async function getPhotographerEarningsDetail(
  organizationId: string,
  photographerId: string
) {
  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const startOfYear = new Date(now.getFullYear(), 0, 1);

  const [thisMonth, ytd, allTime, payouts, pendingEvents] = await Promise.all([
    prisma.payment.aggregate({
      where: {
        organizationId,
        photographerId,
        type: PaymentType.EXPENSE_PHOTOGRAPHER,
        date: { gte: startOfMonth },
      },
      _sum: { amount: true },
      _count: true,
    }),
    prisma.payment.aggregate({
      where: {
        organizationId,
        photographerId,
        type: PaymentType.EXPENSE_PHOTOGRAPHER,
        date: { gte: startOfYear },
      },
      _sum: { amount: true },
      _count: true,
    }),
    prisma.payment.aggregate({
      where: { organizationId, photographerId, type: PaymentType.EXPENSE_PHOTOGRAPHER },
      _sum: { amount: true },
      _count: true,
    }),
    prisma.payment.findMany({
      where: { organizationId, photographerId, type: PaymentType.EXPENSE_PHOTOGRAPHER },
      include: {
        event: { select: { id: true, title: true, eventType: true, clientName: true } },
      },
      orderBy: { date: "desc" },
      take: 25,
    }),
    prisma.event.findMany({
      where: {
        organizationId,
        photographerId,
        status: EventStatus.COMPLETED,
        payments: {
          none: { photographerId, type: PaymentType.EXPENSE_PHOTOGRAPHER },
        },
      },
      include: { invoices: { select: { grandTotal: true } } },
      orderBy: { date: "desc" },
    }),
  ]);

  const pendingTotal = pendingEvents.reduce((sum, e) => {
    const eventValue = e.invoices.reduce((s, i) => s + num(i.grandTotal), 0);
    return sum + Math.round(eventValue * 0.5 * 100) / 100;
  }, 0);

  return {
    thisMonth: {
      total: num(thisMonth._sum.amount),
      count: thisMonth._count,
    },
    yearToDate: {
      total: num(ytd._sum.amount),
      count: ytd._count,
    },
    allTime: {
      total: num(allTime._sum.amount),
      count: allTime._count,
    },
    pending: {
      total: pendingTotal,
      count: pendingEvents.length,
      events: pendingEvents.map((e) => ({
        id: e.id,
        title: e.title,
        date: e.date,
        clientName: e.clientName,
        eventType: e.eventType,
        suggestedPayout:
          Math.round(
            e.invoices.reduce((s, i) => s + num(i.grandTotal), 0) * 0.5 * 100
          ) / 100,
      })),
    },
    payouts: payouts.map((p) => ({
      id: p.id,
      date: p.date,
      amount: num(p.amount),
      method: p.method,
      eventTitle: p.event?.title ?? "—",
      eventType: p.event?.eventType ?? null,
      clientName: p.event?.clientName ?? "—",
    })),
  };
}

export type OrganizationProfile = {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  tagline: string | null;
  invoiceFooter: string | null;
  currency: string;
};

export async function getOrganizationProfile(
  organizationId: string
): Promise<OrganizationProfile | null> {
  return prisma.organization.findUnique({
    where: { id: organizationId },
    select: {
      id: true,
      name: true,
      slug: true,
      logoUrl: true,
      address: true,
      phone: true,
      email: true,
      tagline: true,
      invoiceFooter: true,
      currency: true,
    },
  });
}

export async function getOrganizationBilling(organizationId: string) {
  const [organization, activeMembers] = await Promise.all([
    prisma.organization.findUnique({
      where: { id: organizationId },
      select: {
        id: true,
        name: true,
        plan: true,
        subscriptionStatus: true,
        trialEndsAt: true,
        currentPeriodEnd: true,
        billingCustomerId: true,
        storageUsedBytes: true,
        storageLimitBytes: true,
        createdAt: true,
      },
    }),
    prisma.user.count({ where: { organizationId, active: true } }),
  ]);

  if (!organization) return null;
  return {
    ...organization,
    storageUsedBytes: Number(organization.storageUsedBytes),
    storageLimitBytes: Number(organization.storageLimitBytes),
    activeMembers,
  };
}

export async function getPlatformOrganizations() {
  const organizations = await prisma.organization.findMany({
    select: {
      id: true,
      name: true,
      slug: true,
      plan: true,
      subscriptionStatus: true,
      trialEndsAt: true,
      currentPeriodEnd: true,
      createdAt: true,
      _count: { select: { users: true, events: true, invoices: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return organizations.map((o) => ({
    id: o.id,
    name: o.name,
    slug: o.slug,
    plan: o.plan,
    subscriptionStatus: o.subscriptionStatus,
    trialEndsAt: o.trialEndsAt,
    currentPeriodEnd: o.currentPeriodEnd,
    createdAt: o.createdAt,
    userCount: o._count.users,
    eventCount: o._count.events,
    invoiceCount: o._count.invoices,
  }));
}

export type GalleryPhotoItem = {
  id: string;
  filename: string;
  sizeBytes: number;
  width: number;
  height: number;
  isClientFavorite: boolean;
  previewUrl: string | null;
  uploadedById: string;
  createdAt: Date;
};

async function galleryPhotoItems(
  organizationId: string,
  galleryId: string,
  storageReady: boolean
): Promise<GalleryPhotoItem[]> {
  const photos = await prisma.galleryPhoto.findMany({
    where: { organizationId, galleryId },
    select: {
      id: true,
      filename: true,
      sizeBytes: true,
      width: true,
      height: true,
      isClientFavorite: true,
      previewKey: true,
      uploadedById: true,
      createdAt: true,
    },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });

  return Promise.all(
    photos.map(async ({ previewKey, sizeBytes, ...photo }) => ({
      ...photo,
      sizeBytes: Number(sizeBytes),
      previewUrl: storageReady ? await getPreviewUrl(previewKey) : null,
    }))
  );
}

export async function getGalleryManagerData(
  organizationId: string,
  eventId: string,
  options: { photographerId?: string } = {}
) {
  const event = await prisma.event.findFirst({
    where: {
      id: eventId,
      organizationId,
      ...(options.photographerId ? { photographerId: options.photographerId } : {}),
    },
    select: {
      id: true,
      title: true,
      date: true,
      location: true,
      clientName: true,
      photographer: { select: { id: true, name: true } },
    },
  });
  if (!event) return null;

  const storageReady = isR2Configured();
  const [organization, gallery, invoice] = await Promise.all([
    prisma.organization.findUnique({
      where: { id: organizationId },
      select: {
        storageUsedBytes: true,
        storageLimitBytes: true,
        defaultGalleryExpiryDays: true,
      },
    }),
    prisma.gallery.findFirst({
      where: { organizationId, eventId: event.id },
      select: {
        id: true,
        title: true,
        slug: true,
        status: true,
        pinCode: true,
        expiresAt: true,
        allowDownload: true,
        requirePaidInvoice: true,
        coverPhotoId: true,
        viewCount: true,
        downloadCount: true,
      },
    }),
    getEventInvoiceLock(organizationId, event.id),
  ]);

  const photos = gallery
    ? await galleryPhotoItems(organizationId, gallery.id, storageReady)
    : [];

  return {
    event,
    gallery: gallery ? { ...gallery, photos } : null,
    storage: {
      used: Number(organization?.storageUsedBytes ?? 0),
      limit: Number(organization?.storageLimitBytes ?? 0),
    },
    defaultExpiryDays: organization?.defaultGalleryExpiryDays ?? 45,
    invoice,
    storageReady,
  };
}

export type GalleryManagerData = NonNullable<
  Awaited<ReturnType<typeof getGalleryManagerData>>
>;

export async function getPublicGalleryContent(gallery: {
  id: string;
  organizationId: string;
  eventId: string;
}) {
  const storageReady = isR2Configured();
  const [organization, event, photos, invoice] = await Promise.all([
    getOrganizationProfile(gallery.organizationId),
    prisma.event.findFirst({
      where: { id: gallery.eventId, organizationId: gallery.organizationId },
      select: { title: true, date: true, clientName: true },
    }),
    galleryPhotoItems(gallery.organizationId, gallery.id, storageReady),
    getEventInvoiceLock(gallery.organizationId, gallery.eventId),
  ]);
  if (!organization || !event) return null;

  return {
    organization,
    event,
    photos: photos.map((photo) => ({
      id: photo.id,
      filename: photo.filename,
      width: photo.width,
      height: photo.height,
      isClientFavorite: photo.isClientFavorite,
      previewUrl: photo.previewUrl,
    })),
    invoice,
    storageReady,
  };
}

export async function getStorageUsage(organizationId: string) {
  const organization = await prisma.organization.findUnique({
    where: { id: organizationId },
    select: { storageUsedBytes: true, storageLimitBytes: true },
  });
  return {
    used: Number(organization?.storageUsedBytes ?? 0),
    limit: Number(organization?.storageLimitBytes ?? 0),
  };
}
