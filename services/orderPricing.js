export function priceOrder(items, products) {
    const available = new Map(products.map(product => [String(product._id), product]));
    const lines = [];
    let subtotal = 0;
    for (const { productId, quantity } of items) {
        const id = String(productId);
        const product = available.get(id);
        if (!product || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > product.inStock) {
            throw Object.assign(new Error('Invalid product or quantity'), { status: 422 });
        }
        available.delete(id);
        const discountPercent = product.discountPercent ?? 0;
        const cents = Math.round(Math.round(product.price * 100) * (100 - discountPercent) / 100);
        subtotal += cents * quantity;
        if (!Number.isSafeInteger(subtotal)) throw new Error('Invalid subtotal');
        lines.push({ product: id, quantity, unitPrice: cents / 100, discountPercent });
    }
    return { lines, subtotal };
}
