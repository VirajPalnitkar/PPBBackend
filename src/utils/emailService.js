const transporter = require('../config/mailer');

/**
 * Send order notification email to business only
 * Catches and logs errors without throwing, so app won't crash
 * @param {Object} orderData - Order data to send in email
 * @returns {Promise<Object>} - { success: boolean, message: string }
 */
const sendOrderNotificationEmail = async (orderData) => {
  try {
    const {
      customerName,
      customerEmail,
      orderId,
      items,
      total,
      shippingAddress,
      customerPhone,
    } = orderData;

    // Validate required fields
    if (!customerName || !customerEmail || !orderId || !items || !total || !shippingAddress) {
      console.warn('Missing required fields for order notification email:', {
        customerName: !!customerName,
        customerEmail: !!customerEmail,
        orderId: !!orderId,
        items: !!items,
        total: !!total,
        shippingAddress: !!shippingAddress,
      });
      return {
        success: false,
        message: 'Missing required fields for email',
      };
    }

    // Get business email addresses from environment
    const businessEmails = [
      process.env.BUSINESS_EMAIL_1,
      process.env.BUSINESS_EMAIL_2,
    ].filter(Boolean); // Filter out any undefined/null values

    if (businessEmails.length === 0) {
      console.warn('Business email addresses not configured in environment variables');
      return {
        success: false,
        message: 'Business email addresses not configured',
      };
    }

    // Format items for HTML display
    const itemsHtml = items
      .map(
        (item) =>
          `<tr>
            <td>${item.productName}</td>
            <td>${item.quantity}</td>
            <td>$${item.price.toFixed(2)}</td>
            <td>$${(item.price * item.quantity).toFixed(2)}</td>
          </tr>`
      )
      .join('');

    // Prepare mail options - ONLY send to business emails
    const mailOptions = {
      from: `"Pranav Foods" <${process.env.EMAIL_USER}>`,
      to: businessEmails.join(', '), // Send ONLY to business emails
      subject: `New Order Received - Order #${orderId}`,
      html: `
        <h2>New Order Notification</h2>
        <p>A new order has been received and requires attention.</p>
        
        <h3>Customer Information:</h3>
        <p>
          <strong>Name:</strong> ${customerName}<br>
          <strong>Email:</strong> ${customerEmail}<br>
          <strong>Phone:</strong> ${customerPhone || 'Not provided'}
        </p>

        <h3>Order Details:</h3>
        <p><strong>Order ID:</strong> ${orderId}</p>
        <table border="1" cellpadding="10" style="border-collapse: collapse;">
          <thead>
            <tr style="background-color: #f2f2f2;">
              <th>Product Name</th>
              <th>Quantity</th>
              <th>Unit Price</th>
              <th>Subtotal</th>
            </tr>
          </thead>
          <tbody>
            ${itemsHtml}
          </tbody>
        </table>
        
        <p style="margin-top: 20px;"><strong>Total Amount:</strong> $${total.toFixed(2)}</p>

        <h3>Shipping Address:</h3>
        <p>
          ${shippingAddress.street}<br>
          ${shippingAddress.city}, ${shippingAddress.state} ${shippingAddress.postalCode}<br>
          ${shippingAddress.country}
        </p>
        
        <p style="margin-top: 20px; color: #666;"><em>Please log into your admin panel to process this order.</em></p>
      `,
    };

    // Send email
    await transporter.sendMail(mailOptions);

    console.log(`Order notification email sent successfully for Order ID: ${orderId}`);
    return {
      success: true,
      message: 'Order notification email sent to business',
    };
  } catch (error) {
    // Log error but don't throw - this prevents app crash
    console.error('Error sending order notification email:', {
      error: error.message,
      stack: error.stack,
    });

    return {
      success: false,
      message: 'Failed to send notification email, but order was processed',
      error: error.message,
    };
  }
};

module.exports = {
  sendOrderNotificationEmail,
};