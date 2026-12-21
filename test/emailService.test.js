const assert = require('node:assert/strict');
const test = require('node:test');
const { sendOrderNotificationEmail } = require('../src/utils/emailService');

const originalFetch = global.fetch;
let sentRequest;

let sentMail;
let sendMailAttempts = 0;
let sendMailImplementation = async () => ({});
const emailServicePath = path.resolve(__dirname, '../src/utils/emailService.js');
const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === '../config/mailer' && parent.filename === emailServicePath) {
    return {
      sendMail: async (mail) => {
        sentMail = mail;
        sendMailAttempts += 1;
        return sendMailImplementation(mail);
      },
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};

test.afterEach(() => {
  global.fetch = originalFetch;
  delete process.env.RESEND_API_KEY;
  delete process.env.EMAIL_FROM;
  delete process.env.BUSINESS_EMAIL_1;
  delete process.env.BUSINESS_EMAIL_2;
});

test('sends an email when frontend order fields are missing or malformed', async () => {
  process.env.BUSINESS_EMAIL_1 = 'orders@example.test';
  process.env.BUSINESS_EMAIL_2 = '';
  process.env.EMAIL_USER = 'sender@example.test';
  sentMail = undefined;
  sendMailAttempts = 0;
  sendMailImplementation = async () => ({});

  const result = await sendOrderNotificationEmail({
    customerName: { unexpected: true },
    items: [null, { productName: ['invalid'], quantity: '2', price: '12.50' }],
    total: '12.50',
    shippingAddress: ['invalid'],
  });

  assert.equal(result.success, true);
  assert.equal(result.id, 'email_123');
  assert.equal(sentRequest.url, 'https://api.resend.com/emails');
  assert.equal(sentRequest.headers.Authorization, 'Bearer test-api-key');
  assert.deepEqual(JSON.parse(sentRequest.body).to, ['orders@example.test']);
  assert.equal(JSON.parse(sentRequest.body).from, 'Pranav Foods <orders@pranavpureblends.com>');
  assert.match(JSON.parse(sentRequest.body).html, /Item details were not provided/);
  assert.doesNotMatch(JSON.parse(sentRequest.body).html, /undefined|NaN|\[object Object\]/);
});

test('includes available item values safely and omits malformed amounts', async () => {
  process.env.BUSINESS_EMAIL_1 = 'orders@example.test';
  process.env.BUSINESS_EMAIL_2 = '';
  process.env.EMAIL_USER = 'sender@example.test';
  sentMail = undefined;
  sendMailAttempts = 0;
  sendMailImplementation = async () => ({});

  const result = await sendOrderNotificationEmail({
    orderId: 'ORD-1',
    customerName: '<Test>',
    items: [{ productName: '<Spice>', quantity: 2, price: 3 }],
    total: '6',
    shippingAddress: { city: 'Test City' },
  });

  const html = JSON.parse(sentRequest.body).html;
  assert.equal(result.success, true);
  assert.match(html, /&lt;Spice&gt;/);
  assert.match(html, /\$3\.00/);
  assert.match(html, /\$6\.00/);
  assert.doesNotMatch(html, /<Spice>|Total Amount/);
});

test('reports Resend API errors without claiming the email was sent', async () => {
  process.env.BUSINESS_EMAIL_1 = 'orders@example.test';
  process.env.RESEND_API_KEY = 'test-api-key';
  process.env.EMAIL_FROM = 'orders@pranavpureblends.com';
  mockResend({ status: 403, body: { message: 'domain is not verified' } });

  const result = await sendOrderNotificationEmail({});

  assert.equal(result.success, false);
  assert.equal(result.error, 'domain is not verified');
});

test('reports missing Resend configuration without making an API request', async () => {
  process.env.BUSINESS_EMAIL_1 = 'orders@example.test';
  sentRequest = undefined;
  global.fetch = async () => {
    throw new Error('fetch should not be called without Resend configuration');
  };

  const result = await sendOrderNotificationEmail({});

  assert.equal(result.success, false);
  assert.match(result.message, /RESEND_API_KEY/);
  assert.match(result.message, /EMAIL_FROM/);
  assert.equal(sentRequest, undefined);
});

test('retries a transient SMTP connection timeout', async () => {
  process.env.BUSINESS_EMAIL_1 = 'orders@example.test';
  process.env.BUSINESS_EMAIL_2 = '';
  process.env.EMAIL_USER = 'sender@example.test';
  sentMail = undefined;
  sendMailAttempts = 0;
  sendMailImplementation = async () => {
    if (sendMailAttempts === 1) {
      const error = new Error('Connection timeout');
      error.code = 'ETIMEDOUT';
      error.command = 'CONN';
      throw error;
    }
    return {};
  };

  const result = await sendOrderNotificationEmail({});

  assert.equal(result.success, true);
  assert.equal(sendMailAttempts, 2);
});
