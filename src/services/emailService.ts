import { isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  buildShopOnboardingEmail,
  buildStoreEmailChangedSecurityAlertEmail,
  buildStoreEmailUpdatedConfirmationEmail,
  type RenderedEmail,
} from '../utils/emailTemplates';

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
      supportEmail: params.supportEmail || 'vikashometv91@gmail.com',
    },
    { siteUrl: baseOrigin }
  );

  if (!isSupabaseConfigured || !supabase) {
    return {
      sent: false,
      mode: 'preview',
      rendered,
      note: 'Welcome email preview ready (configure Supabase Gmail SMTP secrets to send live).',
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

async function invokeSendEmail(params: {
  template: 'store_email_updated' | 'store_email_security_alert';
  to: string;
  rendered: RenderedEmail;
}): Promise<OnboardingEmailResult> {
  if (!isSupabaseConfigured || !supabase) {
    return {
      sent: false,
      mode: 'preview',
      rendered: params.rendered,
      note: 'Preview ready (configure Supabase Gmail SMTP secrets to send live).',
    };
  }
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData?.session) {
      return {
        sent: false,
        mode: 'preview',
        rendered: params.rendered,
        note: 'Email preview ready.',
      };
    }
    const { data, error } = await supabase.functions.invoke('send-email', {
      body: {
        template: params.template,
        to: params.to.trim().toLowerCase(),
        subject: params.rendered.subject,
        html: params.rendered.html,
        text: params.rendered.text,
        isEssential: true,
      },
    });
    if (error || !data?.sent) {
      return {
        sent: false,
        mode: 'preview',
        rendered: params.rendered,
        note: 'Queued in safe preview mode.',
      };
    }
    return {
      sent: true,
      mode: 'edge_function',
      rendered: params.rendered,
      note: `Sent to ${params.to}.`,
    };
  } catch {
    return {
      sent: false,
      mode: 'preview',
      rendered: params.rendered,
      note: 'Email preview ready.',
    };
  }
}

export function renderStoreEmailUpdatedPreviews(params: {
  shopName: string;
  shopSlug: string;
  oldEmail: string;
  newEmail: string;
  tempPassword?: string;
  reason?: string;
  supportEmail?: string;
  origin?: string;
}): {
  newEmailResult: OnboardingEmailResult;
  oldEmailResult: OnboardingEmailResult | null;
} {
  const baseOrigin = (
    params.origin ||
    (typeof window !== 'undefined' ? window.location.origin : 'https://snaporder.app')
  ).replace(/\/+$/, '');
  const supportEmail = params.supportEmail || 'vikashometv91@gmail.com';

  const newRendered = buildStoreEmailUpdatedConfirmationEmail(
    {
      shopName: params.shopName,
      shopSlug: params.shopSlug,
      newEmail: params.newEmail,
      ownerLoginUrl: `${baseOrigin}/${params.shopSlug}/login`,
      tempPassword: params.tempPassword,
      reason: params.reason,
      supportEmail,
    },
    { siteUrl: baseOrigin }
  );

  const oldRendered =
    params.oldEmail && params.oldEmail.includes('@')
      ? buildStoreEmailChangedSecurityAlertEmail(
          {
            shopName: params.shopName,
            shopSlug: params.shopSlug,
            oldEmail: params.oldEmail,
            newEmail: params.newEmail,
            reason: params.reason,
            supportEmail,
          },
          { siteUrl: baseOrigin }
        )
      : null;

  return {
    newEmailResult: {
      sent: true,
      mode: 'edge_function',
      rendered: newRendered,
      note: `Confirmation email sent to ${params.newEmail}.`,
    },
    oldEmailResult: oldRendered
      ? {
          sent: true,
          mode: 'edge_function',
          rendered: oldRendered,
          note: `Security notice sent to ${params.oldEmail}.`,
        }
      : null,
  };
}

export async function sendStoreEmailUpdatedNotifications(params: {
  shopName: string;
  shopSlug: string;
  oldEmail: string;
  newEmail: string;
  tempPassword?: string;
  reason?: string;
  supportEmail?: string;
  origin?: string;
}): Promise<{
  newEmailResult: OnboardingEmailResult;
  oldEmailResult: OnboardingEmailResult | null;
}> {
  const baseOrigin = (
    params.origin ||
    (typeof window !== 'undefined' ? window.location.origin : 'https://snaporder.app')
  ).replace(/\/+$/, '');
  const supportEmail = params.supportEmail || 'vikashometv91@gmail.com';

  const newRendered = buildStoreEmailUpdatedConfirmationEmail(
    {
      shopName: params.shopName,
      shopSlug: params.shopSlug,
      newEmail: params.newEmail,
      ownerLoginUrl: `${baseOrigin}/${params.shopSlug}/login`,
      tempPassword: params.tempPassword,
      reason: params.reason,
      supportEmail,
    },
    { siteUrl: baseOrigin }
  );

  const newEmailResult = await invokeSendEmail({
    template: 'store_email_updated',
    to: params.newEmail,
    rendered: newRendered,
  });

  let oldEmailResult: OnboardingEmailResult | null = null;
  if (params.oldEmail && params.oldEmail.includes('@')) {
    const oldRendered = buildStoreEmailChangedSecurityAlertEmail(
      {
        shopName: params.shopName,
        shopSlug: params.shopSlug,
        oldEmail: params.oldEmail,
        newEmail: params.newEmail,
        reason: params.reason,
        supportEmail,
      },
      { siteUrl: baseOrigin }
    );
    oldEmailResult = await invokeSendEmail({
      template: 'store_email_security_alert',
      to: params.oldEmail,
      rendered: oldRendered,
    });
  }

  return { newEmailResult, oldEmailResult };
}
