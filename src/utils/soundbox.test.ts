import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildSoundboxAnnouncement,
  normalizeSoundboxLanguage,
  SOUNDBOX_LANGUAGES,
  SoundboxQueue,
} from './soundbox';

test('supports all 8 Indian languages for Soundbox announcements', () => {
  assert.equal(SOUNDBOX_LANGUAGES.length, 8);
  const codes = SOUNDBOX_LANGUAGES.map((l) => l.code);
  assert.deepEqual(codes, [
    'hi-IN',
    'en-IN',
    'mr-IN',
    'gu-IN',
    'ta-IN',
    'te-IN',
    'kn-IN',
    'bn-IN',
  ]);
});

test('formats exact payment verification phrases in Hindi, English, and regional languages', () => {
  assert.equal(
    buildSoundboxAnnouncement({
      language: 'hi-IN',
      amount: 249.6,
      storeName: 'Sharma Kirana',
    }),
    '250 रुपये Sharma Kirana को प्राप्त हुए। कृपया UTR सत्यापित करें।'
  );
  assert.equal(
    buildSoundboxAnnouncement({
      language: 'en-IN',
      amount: 500,
      storeName: 'Fresh Mart',
    }),
    'Received 500 rupees on Fresh Mart. Please verify UTR.'
  );
  assert.equal(
    buildSoundboxAnnouncement({
      language: 'mr-IN',
      amount: 120,
      storeName: 'Pune Cafe',
    }),
    'Pune Cafe ला 120 रुपये प्राप्त झाले. कृपया UTR तपासा.'
  );
  assert.equal(
    buildSoundboxAnnouncement({
      language: 'gu-IN',
      amount: 99,
      storeName: 'Patel Store',
    }),
    'Patel Store પર 99 રૂપિયા મળ્યા છે. કૃપા કરીને UTR ચકાસો.'
  );
  assert.equal(
    buildSoundboxAnnouncement({
      language: 'ta-IN',
      amount: 150,
      storeName: 'Chennai Spice',
    }),
    'Chennai Spice இல் 150 ரூபாய் பெறப்பட்டது.'
  );
  assert.equal(
    buildSoundboxAnnouncement({
      language: 'te-IN',
      amount: 300,
      storeName: 'Hyd Biryani',
    }),
    'Hyd Biryani లో 300 రూపాయలు స్వీకరించబడ్డాయి.'
  );
  assert.equal(
    buildSoundboxAnnouncement({
      language: 'kn-IN',
      amount: 420,
      storeName: 'Udupi Kitchen',
    }),
    'Udupi Kitchen ನಲ್ಲಿ 420 ರೂಪಾಯಿ ಸ್ವೀಕರಿಸಲಾಗಿದೆ.'
  );
  assert.equal(
    buildSoundboxAnnouncement({
      language: 'bn-IN',
      amount: 180,
      storeName: 'Kolkata Sweets',
    }),
    'Kolkata Sweets-এ 180 টাকা প্রাপ্ত হয়েছে।'
  );
});

test('formats test Soundbox phrase and normalizes unknown language codes', () => {
  assert.equal(normalizeSoundboxLanguage('fr-FR'), 'hi-IN');
  assert.equal(normalizeSoundboxLanguage('en-IN'), 'en-IN');
  assert.equal(
    buildSoundboxAnnouncement({
      language: 'en-IN',
      amount: 100,
      storeName: 'SnapOrder Store',
      isTest: true,
    }),
    '100 rupees received on SnapOrder Store.'
  );
});

test('SoundboxQueue serializes back-to-back announcements so they never cut each other off', async () => {
  const events: string[] = [];
  let inFlight = 0;
  let maxConcurrent = 0;

  const queue = new SoundboxQueue(async (job) => {
    inFlight += 1;
    maxConcurrent = Math.max(maxConcurrent, inFlight);
    events.push(`start:${job.id}`);
    await new Promise((r) => setTimeout(r, 15));
    events.push(`end:${job.id}`);
    inFlight -= 1;
  });

  queue.enqueue({ id: 'ord-1', text: 'first', language: 'en-IN' });
  queue.enqueue({ id: 'ord-2', text: 'second', language: 'hi-IN' });

  await new Promise((r) => setTimeout(r, 60));

  assert.equal(maxConcurrent, 1);
  assert.deepEqual(events, ['start:ord-1', 'end:ord-1', 'start:ord-2', 'end:ord-2']);
});
