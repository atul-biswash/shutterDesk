import { Header } from "@/components/layout/Header";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { getPlatformOrganizations } from "@/lib/data";
import { getSuperAdminPageTenant } from "@/lib/tenant";
import { BRAND_NAME } from "@/lib/brand";
import { formatDate } from "@/lib/constants";
import {
  PLANS,
  getOrganizationAccess,
  subscriptionEndsAt,
  subscriptionStatusLabel,
} from "@/lib/subscription";

const statusVariant = {
  TRIALING: "pending",
  ACTIVE: "success",
  PAST_DUE: "destructive",
  CANCELED: "destructive",
} as const;

export default async function PlatformPage() {
  await getSuperAdminPageTenant();
  const organizations = await getPlatformOrganizations();

  const totals = {
    studios: organizations.length,
    active: organizations.filter((o) => o.subscriptionStatus === "ACTIVE").length,
    trialing: organizations.filter((o) => o.subscriptionStatus === "TRIALING").length,
    locked: organizations.filter((o) => getOrganizationAccess(o) !== "full").length,
  };

  const summary = [
    { label: "Studios", value: totals.studios },
    { label: "Active", value: totals.active },
    { label: "Trialing", value: totals.trialing },
    { label: "Read-only", value: totals.locked },
  ];

  return (
    <div className="flex flex-col min-h-screen">
      <Header title="Platform" subtitle={`All studios on ${BRAND_NAME}`} />

      <div className="flex-1 p-6 space-y-5">
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-4 opacity-0 animate-fade-in">
          {summary.map((item) => (
            <Card key={item.label} className="border-border">
              <CardContent className="p-5">
                <p className="text-[10px] font-sans uppercase tracking-widest text-text-muted">
                  {item.label}
                </p>
                <p className="font-serif text-2xl text-text-primary mt-1.5">
                  {item.value}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>

        <Card className="border-border opacity-0 animate-fade-in-delay-1">
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Studio</TableHead>
                  <TableHead>Plan</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Period Ends</TableHead>
                  <TableHead className="text-right">Users</TableHead>
                  <TableHead className="text-right">Events</TableHead>
                  <TableHead className="text-right">Invoices</TableHead>
                  <TableHead>Joined</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {organizations.map((o) => {
                  const endsAt = subscriptionEndsAt(o);
                  return (
                    <TableRow key={o.id}>
                      <TableCell>
                        <p className="text-sm font-sans text-text-primary">{o.name}</p>
                        <p className="text-[11px] font-mono text-text-muted">{o.slug}</p>
                      </TableCell>
                      <TableCell className="text-sm font-sans text-text-secondary">
                        {PLANS[o.plan].name}
                      </TableCell>
                      <TableCell>
                        <Badge variant={statusVariant[o.subscriptionStatus]}>
                          {subscriptionStatusLabel[o.subscriptionStatus]}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-sm font-sans text-text-secondary">
                        {endsAt ? formatDate(new Date(endsAt)) : "—"}
                      </TableCell>
                      <TableCell className="text-right text-sm font-sans text-text-secondary">
                        {o.userCount}
                      </TableCell>
                      <TableCell className="text-right text-sm font-sans text-text-secondary">
                        {o.eventCount}
                      </TableCell>
                      <TableCell className="text-right text-sm font-sans text-text-secondary">
                        {o.invoiceCount}
                      </TableCell>
                      <TableCell className="text-sm font-sans text-text-muted">
                        {formatDate(o.createdAt)}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
