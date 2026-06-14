// Unit test script to verify DAILY_QUOTA_EXCEEDED and RATE_LIMIT classification logic
import dotenv from 'dotenv';
dotenv.config();

function isDailyQuotaError(err) {
  if (!err) return false;
  if (err.blockType === 'DAILY_QUOTA_EXCEEDED') return true;
  const msg = (err.message || String(err)).toUpperCase();
  const detail = (err.stack || String(err)).toUpperCase();
  const metric = (err.quotaMetric || '').toUpperCase();
  const qId = (err.quotaId || '').toUpperCase();
  return msg.includes('DAILY_QUOTA') || msg.includes('PERDAY') || msg.includes('PER_DAY') || 
         detail.includes('DAILY_QUOTA') || detail.includes('PERDAY') || detail.includes('PER_DAY') ||
         metric.includes('PERDAY') || metric.includes('PER_DAY') ||
         qId.includes('PERDAY') || qId.includes('PER_DAY');
}

function isRateLimitError(err) {
  if (!err) return false;
  const status = err.status;
  const msg = (err.message || String(err)).toUpperCase();
  return status === 429 || msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('RATE_LIMIT') || msg.includes('QUOTA_EXCEEDED');
}

function runTests() {
  console.log('--- RUNNING QUOTA CLASSIFICATION TESTS ---');

  // Test Case 1: Temporary Rate Limit error (no PerDay/DAILY_QUOTA)
  const err1 = new Error('Rate limit exceeded. Please try again later.');
  err1.status = 429;
  err1.quotaMetric = 'requests_per_minute';
  err1.quotaId = 'RequestsPerMinute-FreeTier';
  
  const rateLimitMode = process.env.GEMINI_RATE_LIMIT_MODE === 'true' || true; // simulate true
  
  const isQuotaErr1 = isRateLimitError(err1);
  const isDaily1 = isDailyQuotaError(err1);
  const blockType1 = isDaily1 ? 'DAILY_QUOTA_EXCEEDED' : 'RATE_LIMIT';

  console.log('Test 1 (Temporary Rate Limit):');
  console.log('- Is Quota/Rate Limit Error?', isQuotaErr1);
  console.log('- Is Daily Quota?', isDaily1);
  console.log('- Block Type:', blockType1);
  
  if (isQuotaErr1 && !isDaily1 && blockType1 === 'RATE_LIMIT') {
    console.log('✓ Test 1 Passed');
  } else {
    console.log('✗ Test 1 Failed');
  }

  // Test Case 2: Daily Quota Exceeded error (contains PerDay/DAILY_QUOTA)
  const err2 = new Error('Quota exceeded for Daily requests.');
  err2.status = 429;
  err2.quotaMetric = 'requests_per_day';
  err2.quotaId = 'GenerateRequestsPerDayPerProjectPerModel-FreeTier';

  const isQuotaErr2 = isRateLimitError(err2);
  const isDaily2 = isDailyQuotaError(err2);
  const blockType2 = isDaily2 ? 'DAILY_QUOTA_EXCEEDED' : 'RATE_LIMIT';

  console.log('\nTest 2 (Daily Quota Exceeded):');
  console.log('- Is Quota/Rate Limit Error?', isQuotaErr2);
  console.log('- Is Daily Quota?', isDaily2);
  console.log('- Block Type:', blockType2);

  if (isQuotaErr2 && isDaily2 && blockType2 === 'DAILY_QUOTA_EXCEEDED') {
    console.log('✓ Test 2 Passed');
  } else {
    console.log('✗ Test 2 Failed');
  }

  // Audit Logs output test
  console.log('\nAudit Logs Simulation Output (similar to backend catch block):');
  console.log('[Gemini]');
  console.log('Quota Metric');
  console.log(err2.quotaMetric || 'N/A');

  console.log('[Gemini]');
  console.log('Quota ID');
  console.log(err2.quotaId || 'N/A');

  console.log('[Gemini]');
  console.log('Retry Delay');
  console.log('N/A');

  console.log('[Gemini]');
  console.log('Tipo do bloqueio');
  console.log(blockType2);

  console.log('[Gemini]');
  console.log('Entrou em waiting_quota');
}

runTests();
