# Architecture

A server-rendered React application. Each page is a route; the cart is held server-side and keyed by a
signed cookie.

Adding an item to the cart:

1. The browser sends `POST /cart/items` to checkout.
2. Checkout asks the promotions service to price the cart.
3. Promotions returns the discounts.
4. Checkout returns the updated cart to the browser.
