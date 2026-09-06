const express = require('express');
const Razorpay = require('razorpay');
const crypto = require('crypto');
const cors = require('cors');
const { sendOrderNotificationEmail } = require('../utils/emailService');

// Initialize Razorpay instance
const razorpay = new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID, // Add your Razorpay Key ID
  key_secret: process.env.RAZORPAY_KEY_SECRET // Add your Razorpay Key Secret
});

// Create Razorpay Order
app.post('/api/payment/create-order', async (req, res) => {
  try {
    const { amount, currency = 'INR', receipt, customerInfo, items } = req.body;

    // Amount should be in smallest currency unit (paise for INR)
    const amountInPaise = Math.round(amount * 100);

    const options = {
      amount: amountInPaise,
      currency: currency,
      receipt: receipt || `order_${Date.now()}`,
      notes: {
        customer_name: customerInfo?.name,
        customer_email: customerInfo?.email,
        customer_phone: customerInfo?.phone,
        items_count: items?.length || 0
      }
    };

    const order = await razorpay.orders.create(options);
    
    res.json({
      success: true,
      order_id: order.id,
      amount: order.amount,
      currency: order.currency,
      key_id: process.env.RAZORPAY_KEY_ID
    });

  } catch (error) {
    console.error('Error creating Razorpay order:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create payment order',
      error: error.message
    });
  }
});

// Verify Razorpay Payment
app.post('/api/payment/verify', async (req, res) => {
  try {
    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      orderData
    } = req.body;

    // Verify signature
    const expectedSignature = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update(razorpay_order_id + '|' + razorpay_payment_id)
      .digest('hex');

    if (expectedSignature !== razorpay_signature) {
      return res.status(400).json({
        success: false,
        message: 'Payment verification failed - Invalid signature'
      });
    }

    // Fetch payment details from Razorpay to double-check
    const payment = await razorpay.payments.fetch(razorpay_payment_id);
    
    if (payment.status !== 'captured') {
      return res.status(400).json({
        success: false,
        message: 'Payment not captured'
      });
    }

    // Payment is verified, save order to database
    const order = {
      id: orderData.orderId,
      razorpay_order_id: razorpay_order_id,
      razorpay_payment_id: razorpay_payment_id,
      items: orderData.items,
      customerInfo: orderData.customerInfo,
      date: new Date().toISOString(),
      status: 'completed',
      total: orderData.total,
      paymentMethod: 'razorpay',
      paymentStatus: 'paid'
    };

    // Here you would save the order to your database
    // await saveOrderToDatabase(order);

    console.log('Payment verified and order saved:', order.id);

    // Send notification email to business asynchronously (fire and forget)
    // This won't block the response and won't crash if email fails
    sendOrderNotificationEmail({
      customerName: orderData.customerInfo.name,
      customerEmail: orderData.customerInfo.email,
      customerPhone: orderData.customerInfo.phone,
      orderId: order.id,
      items: orderData.items,
      total: orderData.total,
      shippingAddress: orderData.customerInfo.address,
    }).catch((err) => {
      // This catch won't be reached due to error handling in emailService,
      // but kept for extra safety
      console.error('Unexpected error in email service:', err);
    });

    res.json({
      success: true,
      message: 'Payment verified successfully',
      order_id: order.id,
      payment_id: razorpay_payment_id
    });

  } catch (error) {
    console.error('Error verifying payment:', error);
    res.status(500).json({
      success: false,
      message: 'Payment verification failed',
      error: error.message
    });
  }
});

// Get payment status
app.get('/api/payment/status/:payment_id', async (req, res) => {
  try {
    const { payment_id } = req.params;
    const payment = await razorpay.payments.fetch(payment_id);
    
    res.json({
      success: true,
      payment_id: payment.id,
      status: payment.status,
      amount: payment.amount,
      currency: payment.currency,
      method: payment.method,
      created_at: payment.created_at
    });

  } catch (error) {
    console.error('Error fetching payment status:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch payment status',
      error: error.message
    });
  }
});

// Webhook endpoint for Razorpay events
app.post('/api/payment/webhook', (req, res) => {
  try {
    const webhookSignature = req.headers['x-razorpay-signature'];
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
    
    // Verify webhook signature
    const expectedSignature = crypto
      .createHmac('sha256', webhookSecret)
      .update(JSON.stringify(req.body))
      .digest('hex');

    if (webhookSignature !== expectedSignature) {
      return res.status(400).json({ message: 'Invalid webhook signature' });
    }

    const event = req.body.event;
    const paymentEntity = req.body.payload.payment.entity;

    console.log('Webhook event received:', event);

    switch (event) {
      case 'payment.captured':
        console.log('Payment captured:', paymentEntity.id);
        // Update order status in database
        break;
      
      case 'payment.failed':
        console.log('Payment failed:', paymentEntity.id);
        // Update order status in database
        break;
      
      default:
        console.log('Unhandled webhook event:', event);
    }

    res.json({ status: 'ok' });

  } catch (error) {
    console.error('Webhook error:', error);
    res.status(500).json({ message: 'Webhook processing failed' });
  }
});


// If running this file directly
if (require.main === module) {
  const PORT = process.env.PORT || 3001;
  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
}