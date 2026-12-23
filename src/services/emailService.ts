import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { buildShopOnboardingEmail, type RenderedEmail } from '../utils/emailTemplates';

export interface OnboardingEmailResult {
  sent: boolean;
  mode: 'edge_function' | 'preview';
  rendered: RenderedEmail;
  note?: string;
}

/**
 * Prepares the branded Shop Onboarding Welcome Email and dispatches it through
 * the authenticated `send-email` Supabase Edge Function when a live session exists.
 */
export async function sendOnboardingWelcomeEmail(params: {
  ownerEmail: string;
  ownerName: string;
  shopName: string;
  shopSlug: string;
  category?: string;
  registeredAddress?: string;
  mobileNumber?: string;
  tempPassword?: string;
  supportEmail?: string;
  origin?: string;
}): Promise<OnboardingEmailResult> {
  const baseOrigin = (
    params.origin ||
    (typeof window !== 'undefined' ? window.location.origin : 'https://snaporder.app')
  ).replace(/\/+$/, '');

  const rendered = buildShopOnboardingEmail(
    {
      ownerName: params.ownerName,
      shopName: params.shopName,
      category: params.category,
      registeredAddress: params.registeredAddress,
      mobileNumber: params.mobileNumber,
      ownerEmail: params.ownerEmail,
      tempPassword: params.tempPassword,
      storefrontUrl: `${baseOrigin}/${params.shopSlug}`,
      ownerLoginUrl: `${baseOrigin}/${params.shopSlug}/login`,
      supportEmail: params.supportEmail || 'snaporder.support@gmail.com',
    },
    { siteUrl: baseOrigin }
  );

  if (!isSupabaseConfigured || !supabase) {
    return {
      sent: false,
      mode: 'preview',
      rendered,
      note: 'Welcome email preview ready (connect Supabase + Resend to send live).',
    };
  }

  try {
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData?.session) {
      return {
        sent: false,
        mode: 'preview',
        rendered,
        note: 'Welcome email prepared (confirm your email address to activate live delivery).',
      };
    }

    const { data, error } = await supabase.functions.invoke('send-email', {
      body: {
        template: 'shop_onboarding',
        to: params.ownerEmail.trim().toLowerCase(),
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
        isEssential: true,
      },
    });

    if (error || !data?.sent) {
      return {
        sent: false,
        mode: 'preview',
        rendered,
        note:
          data?.preview || !error
            ? 'Welcome email queued in preview mode until live email delivery is configured.'
            : 'Welcome email preview generated locally.',
      };
    }

    return {
      sent: true,
      mode: 'edge_function',
      rendered,
      note: `Welcome email sent to ${params.ownerEmail}.`,
    };
  } catch {
    return {
      sent: false,
      mode: 'preview',
      rendered,
      note: 'Welcome email preview ready.',
    };
  }
}
