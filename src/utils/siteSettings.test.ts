import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildSupportWhatsAppUrl,
  DEFAULT_DEMO_VIDEO,
  DEFAULT_SITE_CONTACT,
  isValidEmailOrEmpty,
  isValidVideoUrl,
  parseDemoVideoEmbed,
  resolveSiteSettings,
} from './siteSettings';

describe('Dynamic site settings & fallback resolver', () => {
  it('falls back to static defaults when settings are missing or blank', () => {
    const resolved = resolveSiteSettings(undefined);
    assert.equal(resolved.contact.supportEmail, DEFAULT_SITE_CONTACT.supportEmail);
    assert.equal(resolved.contact.whatsappNumber, DEFAULT_SITE_CONTACT.whatsappNumber);
    assert.equal(resolved.demoVideo.url, '');
    assert.equal(resolved.demoVideo.title, DEFAULT_DEMO_VIDEO.title);

    const partial = resolveSiteSettings({
      contact: {
        ...DEFAULT_SITE_CONTACT,
        supportEmail: '   ',
        billingEmail: 'care@myshop.in',
        officeAddress: 'MG Road, Bengaluru 560001',
        whatsappNumber: '',
      },
      demoVideo: {
        url: 'javascript:alert(1)',
        title: '   ',
        description: 'Quick tour',
        sourceType: 'url',
      },
    });
    assert.equal(partial.contact.supportEmail, DEFAULT_SITE_CONTACT.supportEmail);
    assert.equal(partial.contact.billingEmail, 'care@myshop.in');
    assert.equal(partial.contact.officeAddress, 'MG Road, Bengaluru 560001');
    assert.equal(partial.contact.whatsappNumber, DEFAULT_SITE_CONTACT.whatsappNumber);
    assert.equal(partial.demoVideo.url, '');
    assert.equal(partial.demoVideo.title, DEFAULT_DEMO_VIDEO.title);
    assert.equal(partial.demoVideo.description, 'Quick tour');
  });

  it('validates safe video URLs and blocks unsafe protocols', () => {
    assert.equal(isValidVideoUrl('https://cdn.example.com/demo.mp4'), true);
    assert.equal(isValidVideoUrl('/assets/demo.mp4'), true);
    assert.equal(isValidVideoUrl('javascript:alert(1)'), false);
    assert.equal(isValidVideoUrl('data:text/html,<script>alert(1)</script>'), false);
    assert.equal(isValidVideoUrl('//evil.example/video.mp4'), false);
    assert.equal(isValidVideoUrl('not-a-url'), false);
  });

  it('parses YouTube, Vimeo, and direct video URLs cleanly', () => {
    assert.deepEqual(parseDemoVideoEmbed('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), {
      kind: 'youtube',
      embedUrl: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0',
    });
    assert.deepEqual(parseDemoVideoEmbed('https://youtu.be/dQw4w9WgXcQ'), {
      kind: 'youtube',
      embedUrl: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0',
    });
    assert.deepEqual(parseDemoVideoEmbed('https://vimeo.com/123456789'), {
      kind: 'vimeo',
      embedUrl: 'https://player.vimeo.com/video/123456789',
    });
    assert.deepEqual(parseDemoVideoEmbed('https://proj.supabase.co/storage/v1/object/public/snaporder-media/demo.mp4'), {
      kind: 'video',
      src: 'https://proj.supabase.co/storage/v1/object/public/snaporder-media/demo.mp4',
    });
    assert.deepEqual(parseDemoVideoEmbed(''), { kind: 'none' });
    assert.deepEqual(parseDemoVideoEmbed('javascript:alert(1)'), { kind: 'none' });
  });

  it('validates optional emails and formats WhatsApp support URL', () => {
    assert.equal(isValidEmailOrEmpty(''), true);
    assert.equal(isValidEmailOrEmpty('support@example.in'), true);
    assert.equal(isValidEmailOrEmpty('bad-email'), false);

    const wa = buildSupportWhatsAppUrl('+91 98765 43210');
    assert.ok(wa && wa.startsWith('https://wa.me/919876543210?text='));
    assert.equal(buildSupportWhatsAppUrl('123'), null);
  });
});
