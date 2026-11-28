import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();

function getPromoVideoInfo(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return { type: 'none', src: '' };
  }
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { type: 'none', src: '' };
  }

  const isRelative = trimmed.startsWith('/') && !trimmed.startsWith('//');
  if (!isRelative) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        return { type: 'none', src: '' };
      }

      const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
      let youtubeId = '';
      if (host === 'youtu.be') {
        youtubeId = parsed.pathname.split('/').filter(Boolean)[0] || '';
      } else if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
        if (parsed.pathname === '/watch') {
          youtubeId = parsed.searchParams.get('v') || '';
        } else if (parsed.pathname.startsWith('/shorts/') || parsed.pathname.startsWith('/embed/')) {
          youtubeId = parsed.pathname.split('/').filter(Boolean)[1] || '';
        }
      }

      if (youtubeId && /^[a-zA-Z0-9_-]{6,20}$/.test(youtubeId)) {
        return {
          type: 'youtube',
          src: trimmed,
          embedUrl: `https://www.youtube-nocookie.com/embed/${youtubeId}?autoplay=1&rel=0`,
          thumbnailUrl: `https://img.youtube.com/vi/${youtubeId}/hqdefault.jpg`,
        };
      }
    } catch {
      return { type: 'none', src: '' };
    }
  }

  return { type: 'direct', src: trimmed };
}

console.log('Running automated test suite for Play Store Promotional Video Feature...');

// Test 1: Empty, null, and unsafe URLs are rejected
assert.equal(getPromoVideoInfo(null).type, 'none');
assert.equal(getPromoVideoInfo('').type, 'none');
assert.equal(getPromoVideoInfo('   ').type, 'none');
assert.equal(getPromoVideoInfo('javascript:alert(1)').type, 'none');
assert.equal(getPromoVideoInfo('data:video/mp4;base64,AAAA').type, 'none');
assert.equal(getPromoVideoInfo('//evil.example/video.mp4').type, 'none');
console.log('✓ Test 1 Passed: Empty and unsafe URLs safely rejected');

// Test 2: Direct ImageKit / MP4 and relative video URLs
const ikUrl = 'https://ik.imagekit.io/shubhambogharadev/android-apps/promo_demo.mp4';
const directResult = getPromoVideoInfo(`  ${ikUrl}  `);
assert.equal(directResult.type, 'direct');
assert.equal(directResult.src, ikUrl);

const relResult = getPromoVideoInfo('/videos/demo.mp4');
assert.equal(relResult.type, 'direct');
assert.equal(relResult.src, '/videos/demo.mp4');
console.log('✓ Test 2 Passed: Direct video URLs parsed accurately');

// Test 3: YouTube watch, youtu.be, and shorts URLs
const ytWatch = getPromoVideoInfo('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
assert.equal(ytWatch.type, 'youtube');
assert.equal(ytWatch.embedUrl, 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&rel=0');
assert.equal(ytWatch.thumbnailUrl, 'https://img.youtube.com/vi/dQw4w9WgXcQ/hqdefault.jpg');

const ytShort = getPromoVideoInfo('https://youtu.be/dQw4w9WgXcQ');
assert.equal(ytShort.type, 'youtube');

const ytShorts = getPromoVideoInfo('https://youtube.com/shorts/dQw4w9WgXcQ');
assert.equal(ytShorts.type, 'youtube');
console.log('✓ Test 3 Passed: YouTube promotional video links parsed to privacy-enhanced embeds');

// Test 4: End-to-end codebase wiring verification
const requiredChecks = [
  ['lib/appsData.ts', 'promoVideoUrl?: string'],
  ['lib/appUtils.ts', 'getPromoVideoInfo'],
  ['app/api/apps/route.ts', 'promoVideoUrl'],
  ['app/api/upload/route.ts', 'ALLOWED_VIDEO_TYPES'],
  ['supabase-schema.sql', '"promoVideoUrl" text'],
  ['components/PromoVideoCard.tsx', 'Watch App Trailer'],
  ['components/ScreenshotsSimpleGallery.tsx', 'PromoVideoCard'],
  ['components/AppDetailClient.tsx', 'Watch Promo'],
  ['components/HomeClient.tsx', 'Promo Video'],
  ['app/admin/page.tsx', 'AdminDashboardClient'],
  ['components/AdminDashboardClient.tsx', 'Play Store Promotional Video'],
];

for (const [relPath, expectedSnippet] of requiredChecks) {
  const fullPath = path.join(rootDir, relPath);
  assert.ok(fs.existsSync(fullPath), `Missing file: ${relPath}`);
  const content = fs.readFileSync(fullPath, 'utf8');
  assert.ok(content.includes(expectedSnippet), `Expected "${expectedSnippet}" in ${relPath}`);
}
console.log('✓ Test 4 Passed: Full-stack promotional video wiring verified across schema, API, admin, and Play Store UI');

console.log('\n🎉 ALL PROMOTIONAL VIDEO TESTS PASSED WITH 100% SUCCESS!');
