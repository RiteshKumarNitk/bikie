import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { OfferService, formatIstDate } from "@bikie/services";
import { CampaignActions } from "./CampaignActions";

// ADR-103 — public landing page for a campaign QR code / share link. No login needed (excluded
// from the proxy matcher). Shows the benefit, the code to enter in the app and store buttons.
export const dynamic = "force-dynamic";

const PLAY_STORE_URL =
  process.env.PLAY_STORE_URL ?? "https://play.google.com/store/apps/details?id=com.bikie.mobile";
const APP_STORE_URL = process.env.APP_STORE_URL ?? null;

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }): Promise<Metadata> {
  const { code } = await params;
  const campaign = await OfferService.getPublicCampaign(code);
  return { title: campaign ? `${campaign.name} — BIKIE` : "BIKIE" };
}

const AUDIENCE_LABEL = {
  RIDER: "For riders",
  SERVICE_PROVIDER: "For service providers",
  BOTH: "For riders and service providers",
} as const;

export default async function CampaignPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const campaign = await OfferService.getPublicCampaign(code);
  if (!campaign) notFound();

  return (
    <main className="min-h-screen bg-background px-4 py-10 text-foreground">
      <div className="mx-auto max-w-md">
        {campaign.bannerUrl && (
          <img src={campaign.bannerUrl} alt="" className="mb-6 aspect-[16/9] w-full rounded-3xl object-cover" />
        )}
        <p className="text-xs font-semibold uppercase tracking-wider text-accent-text">BIKIE</p>
        <h1 className="mt-2 text-3xl font-semibold">{campaign.name}</h1>
        <p className="mt-2 text-lg">{campaign.durationLabel} free BIKIE membership</p>
        <p className="mt-1 text-sm text-foreground/60">
          {AUDIENCE_LABEL[campaign.audience]}
          {campaign.location ? ` · ${campaign.location}` : ""}
          {campaign.endsAt ? ` · Claim by ${formatIstDate(new Date(campaign.endsAt))}` : ""}
        </p>
        {campaign.spotsLeft !== null && (
          <p className="mt-1 text-sm text-foreground/60">{campaign.spotsLeft} spots left</p>
        )}
        {campaign.description && <p className="mt-4 text-sm text-foreground/80">{campaign.description}</p>}

        <CampaignActions code={campaign.code} playStoreUrl={PLAY_STORE_URL} appStoreUrl={APP_STORE_URL} />

        <ol className="mt-8 list-decimal space-y-1 pl-5 text-sm text-foreground/70">
          <li>Install or open the BIKIE app.</li>
          <li>Sign in with your mobile number.</li>
          <li>Go to Membership and tap &quot;Have a code?&quot;.</li>
          <li>Enter the code above to claim your free membership.</li>
        </ol>

        {campaign.terms && (
          <details className="mt-6 text-xs text-foreground/50">
            <summary className="cursor-pointer">Terms and conditions</summary>
            <p className="mt-2 whitespace-pre-line">{campaign.terms}</p>
          </details>
        )}
      </div>
    </main>
  );
}
