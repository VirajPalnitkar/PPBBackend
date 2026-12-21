const assert = require('node:assert/strict');
const path = require('node:path');
const Module = require('node:module');
const test = require('node:test');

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

const { sendOrderNotificationEmail } = require('../src/utils/emailService');
Module._load = originalLoad;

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
  assert.equal(sentMail.to, 'orders@example.test');
  assert.match(sentMail.html, /Item details were not provided/);
  assert.doesNotMatch(sentMail.html, /undefined|NaN|\[object Object\]/);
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

  assert.equal(result.success, true);
  assert.match(sentMail.html, /&lt;Spice&gt;/);
  assert.match(sentMail.html, /\$3\.00/);
  assert.match(sentMail.html, /\$6\.00/);
  assert.doesNotMatch(sentMail.html, /<Spice>|Total Amount/);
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
