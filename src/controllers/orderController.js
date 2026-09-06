const Order = require('../models/Order');
const { sendOrderNotificationEmail } = require('../utils/emailService');
const generateOrderId = require('../utils/orderIdGenerator'); // If you decide to generate IDs in backend

// @desc    Get all orders
// @route   GET /api/orders
// @access  Public (or Private for Admin)
exports.getOrders = async (req, res, next) => {
  try {
    const orders = await Order.find({});
    res.status(200).json(orders);
  } catch (error) {
    next(error);
  }
};

// @desc    Create a new order
// @route   POST /api/orders
// @access  Public
exports.createOrder = async (req, res, next) => {
  try {
    const orderData = req.body;

    // Validate incoming data (basic example)
    if (!orderData.items || orderData.items.length === 0 || !orderData.customerInfo || !orderData.total) {
      const error = new Error('Missing required order fields');
      error.status = 400;
      return next(error);
    }

    // Use frontend ID or generate if frontend doesn't provide
    orderData.id = orderData.id || generateOrderId(); // Uncomment if you want to generate in backend

    const newOrder = new Order(orderData);
    await newOrder.save();

    // Send notification email to business asynchronously (fire and forget)
    // This won't block the response and won't crash if email fails
    sendOrderNotificationEmail({
      customerName: orderData.customerInfo.name,
      customerEmail: orderData.customerInfo.email,
      customerPhone: orderData.customerInfo.phone,
      orderId: newOrder.id,
      items: orderData.items,
      total: orderData.total,
      shippingAddress: orderData.customerInfo.address,
    }).catch((err) => {
      // This catch won't be reached due to error handling in emailService,
      // but kept for extra safety
      console.error('Unexpected error in email service:', err);
    });

    res.status(201).json(newOrder);
  } catch (error) {
    // Handle validation errors from Mongoose
    if (error.name === 'ValidationError') {
      const customError = new Error(error.message);
      customError.status = 400;
      return next(customError);
    }
    next(error);
  }
};

// @desc    Get a specific order by ID
// @route   GET /api/orders/:id
// @access  Public (or Private for Admin)
exports.getOrderById = async (req, res, next) => {
  try {
    const order = await Order.findOne({ id: req.params.id }); // Find by 'id' field, not _id

    if (!order) {
      const error = new Error(`Order with ID ${req.params.id} not found`);
      error.status = 404;
      return next(error);
    }
    res.status(200).json(order);
  } catch (error) {
    next(error);
  }
};

// @desc    Update an existing order
// @route   PUT /api/orders/:id
// @access  Public (or Private for Admin)
exports.updateOrder = async (req, res, next) => {
  try {
    const { id } = req.params;
    const updateFields = req.body;

    const updatedOrder = await Order.findOneAndUpdate(
      { id: id },
      { $set: updateFields },
      { new: true, runValidators: true } // Return the updated document and run schema validators
    );

    if (!updatedOrder) {
      const error = new Error(`Order with ID ${id} not found`);
      error.status = 404;
      return next(error);
    }
    res.status(200).json(updatedOrder);
  } catch (error) {
    if (error.name === 'ValidationError') {
      const customError = new Error(error.message);
      customError.status = 400;
      return next(customError);
    }
    next(error);
  }
};

// @desc    Delete an order
// @route   DELETE /api/orders/:id
// @access  Public (or Private for Admin)
exports.deleteOrder = async (req, res, next) => {
  try {
    const { id } = req.params;
    const result = await Order.deleteOne({ id: id });

    if (result.deletedCount === 0) {
      const error = new Error(`Order with ID ${id} not found`);
      error.status = 404;
      return next(error);
    }
    res.status(204).send(); // No content
  } catch (error) {
    next(error);
  }
};

// @desc    Send order notification email to business (manual trigger)
// @route   POST /api/orders/send-notification
// @access  Public
exports.sendOrderNotification = async (req, res, next) => {
  try {
    const { customerName, customerEmail, customerPhone, orderId, items, total, shippingAddress } = req.body;

    const emailResult = await sendOrderNotificationEmail({
      customerName,
      customerEmail,
      customerPhone,
      orderId,
      items,
      total,
      shippingAddress,
    });

    if (emailResult.success) {
      res.status(200).json(emailResult);
    } else {
      // Still return 200 because order was processed, just log email issue
      res.status(200).json({
        ...emailResult,
        orderProcessed: true,
      });
    }
  } catch (error) {
    console.error('Unexpected error in sendOrderNotification:', error);
    // Don't let unexpected errors crash the app
    res.status(200).json({
      success: false,
      message: 'Order processed, but notification email could not be sent',
      orderProcessed: true,
    });
  }
};