const getText = (value) => {
  if (typeof value === 'string') {
    return value.trim();
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  return '';
};

const escapeHtml = (value) =>
  getText(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const formatMoney = (value) =>
  typeof value === 'number' && Number.isFinite(value) ? `$${value.toFixed(2)}` : '';

const formatItemRow = (item) => {
  if (!item || typeof item !== 'object' || Array.isArray(item)) {
    return '';
  }

  const name = escapeHtml(item.productName || item.name);
  const quantity =
    typeof item.quantity === 'number' && Number.isFinite(item.quantity)
      ? escapeHtml(item.quantity)
      : '';
  const price = formatMoney(item.price);
  const subtotal =
    typeof item.price === 'number' &&
    Number.isFinite(item.price) &&
    typeof item.quantity === 'number' &&
    Number.isFinite(item.quantity)
      ? formatMoney(item.price * item.quantity)
      : '';

  if (!name && !quantity && !price && !subtotal) {
    return '';
  }

  return `<tr>
    <td>${name}</td>
    <td>${quantity}</td>
    <td>${price}</td>
    <td>${subtotal}</td>
  </tr>`;
};

/**
 * Send order notification email to business only
 * Catches and logs errors without throwing, so app won't crash
 * @param {Object} orderData - Order data to send in email
 * @returns {Promise<Object>} - { success: boolean, message: string }
 */
const sendOrderNotificationEmail = async (orderData) => {
  try {
    const data =
      orderData && typeof orderData === 'object' && !Array.isArray(orderData)
        ? orderData
        : {};
    const {
      customerName,
      customerEmail,
      orderId,
      items,
      total,
      shippingAddress,
      customerPhone,
    } = data;

    // Get business email addresses from environment
    const businessEmails = [
      process.env.BUSINESS_EMAIL_1,
      process.env.BUSINESS_EMAIL_2,
    ].filter((email) => typeof email === 'string' && email.trim());

    if (businessEmails.length === 0) {
      console.warn('Business email addresses not configured in environment variables');
      return {
        success: false,
        message: 'Business email addresses not configured',
      };
    }

    const resendApiKey = process.env.RESEND_API_KEY;
    const sender = process.env.EMAIL_FROM;
    if (!resendApiKey || !sender) {
      const missing = [
        !resendApiKey && 'RESEND_API_KEY',
        !sender && 'EMAIL_FROM',
      ].filter(Boolean);
      console.error(`Resend email configuration missing: ${missing.join(', ')}`);
      return {
        success: false,
        message: `Email configuration missing: ${missing.join(', ')}`,
      };
    }

    const address =
      shippingAddress && typeof shippingAddress === 'object' && !Array.isArray(shippingAddress)
        ? shippingAddress
        : {};
    const itemRows = Array.isArray(items) ? items.map(formatItemRow).filter(Boolean) : [];
    const itemsHtml = itemRows.length
      ? itemRows.join('')
      : '<tr><td colspan="4">Item details were not provided.</td></tr>';
    const addressHtml = ['street', 'city', 'state', 'postalCode', 'country']
      .map((field) => escapeHtml(address[field]))
      .filter(Boolean)
      .join('<br>');
    const orderIdText = getText(orderId).replace(/[\r\n]/g, '');
    const customerDetails = [
      ['Name', customerName],
      ['Email', customerEmail],
      ['Phone', customerPhone],
    ]
      .map(([label, value]) => {
        const text = escapeHtml(value);
        return text ? `<strong>${label}:</strong> ${text}<br>` : '';
      })
      .filter(Boolean)
      .join('');

    const mailOptions = {
      from: sender,
      to: businessEmails.map((email) => email.trim()),
      subject: orderIdText
        ? `New Order Received - Order #${orderIdText}`
        : 'New Order Notification',
      html: `
        <h2>New Order Notification</h2>
        <p>A new order has been received and requires attention.</p>
        
        <h3>Customer Information:</h3>
        <p>${customerDetails || 'Customer details were not provided.'}</p>

        <h3>Order Details:</h3>
        ${orderIdText ? `<p><strong>Order ID:</strong> ${escapeHtml(orderIdText)}</p>` : ''}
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
        
        ${
          typeof total === 'number' && Number.isFinite(total)
            ? `<p style="margin-top: 20px;"><strong>Total Amount:</strong> ${formatMoney(total)}</p>`
            : ''
        }

        <h3>Shipping Address:</h3>
        <p>${addressHtml || 'Shipping address was not provided.'}</p>
        
        <p style="margin-top: 20px; color: #666;"><em>Please log into your admin panel to process this order.</em></p>
      `,
    };

    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(mailOptions),
      signal: AbortSignal.timeout(10000),
    });

    const responseBody = await response.text();
    let responseData;
    try {
      responseData = responseBody ? JSON.parse(responseBody) : {};
    } catch {
      responseData = {};
    }

    if (!response.ok) {
      const providerMessage =
        typeof responseData.message === 'string'
          ? responseData.message
          : `Resend API returned HTTP ${response.status}`;
      const error = new Error(providerMessage);
      error.status = response.status;
      throw error;
    }

    console.log(
      `Order notification email accepted by Resend${orderIdText ? ` for Order ID: ${orderIdText}` : ''}`
    );
    return {
      success: true,
      message: 'Order notification email accepted by Resend for delivery',
      id: responseData.id,
    };
  } catch (error) {
    // Log error but don't throw - this prevents app crash
    console.error('Error sending order notification email:', {
      error: error.message,
      status: error.status,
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