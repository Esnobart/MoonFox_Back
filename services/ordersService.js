import Order from '../models/ordersModel.js';
import Product from '../models/productsModel.js';
import { priceOrder } from './orderPricing.js';

async function createSumupCheckout({ reference, amount, currency }) {
    const apiKey = process.env.SUMUP_API_KEY;
    const merchantCode = process.env.SUMUP_MERCHANT_CODE;

    if (!apiKey || !merchantCode) {
        throw new Error('SumUp credentials are missing');
    }

    if (!reference || !currency || !Number.isFinite(amount) || amount <= 0) {
        throw new Error('Invalid checkout parameters');
    }

    const response = await fetch('https://api.sumup.com/v0.1/checkouts', {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({
            checkout_reference: reference,
            amount,
            currency,
            merchant_code: merchantCode,
            description: `MoonFox order ${reference}`
        }),
        signal: AbortSignal.timeout(10000)
    });

    const checkout = await response.json().catch(() => null);

    if (!response.ok || !checkout?.id) {
        const error = new Error(
            `SumUp checkout creation failed (${response.status})`
        );
        error.status = 502;
        throw error;
    }

    return checkout;
}

export async function checkoutService(orderData) {
    const items = orderData?.items;
    if (!Array.isArray(items) || !items.length || items.some(item => !/^[a-f0-9]{24}$/i.test(item?.productId))) {
        throw Object.assign(new Error('Invalid order data'), { status: 422 });
    }
    const products = await Product.find({ _id: { $in: items.map(item => item.productId) } })
        .select('price discountPercent inStock').lean();
    const { lines, subtotal } = priceOrder(items, products);
    const shipping = 1299;
    const order = new Order({
        user: orderData.user,
        products: lines,
        totalItemsPrice: subtotal / 100,
        totalShippingPrice: shipping / 100,
        totalPrice: (subtotal + shipping) / 100,
        customer: orderData.customer,
        address: orderData.address,
        status: 'Pending'
    });

    await order.save();

    const checkout = await createSumupCheckout({
        reference: order._id.toString(),
        amount: order.totalPrice,
        currency: process.env.SUMUP_CURRENCY
    });

    order.sumupCheckoutId = checkout.id;
    await order.save();

    return true; 
}