/* Shared script for Promixa Life Sciences
   Responsibilities:
   - Fetch products.json and merge with admin-created products in localStorage
   - Render product lists (index), product details (product), cart, and admin panels
   - Manage cart operations in localStorage (promixa_cart)
   - Manage admin products (promixa_products_admin) and orders (promixa_orders) in localStorage
*/

const PRODUCTS_JSON = 'products.json';
const ADMIN_PRODUCTS_KEY = 'promixa_products_admin';
const CART_KEY = 'promixa_cart';
const ORDERS_KEY = 'promixa_orders';

/* Optional: configure your backend endpoint that reads from MongoDB Atlas.
   If this is not available, the renderer will fall back to local storage ORDERS_KEY. */
const ORDERS_API_URL = '/api/orders'; // change to your real API (e.g. https://api.example.com/orders)

/* --- Storage helpers --- */
function readJSON(key){ try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch(e){ return null; } }
function writeJSON(key, val){ localStorage.setItem(key, JSON.stringify(val)); }

/* --- Products: fetch and merge --- */
async function loadProducts(){
  const resp = await fetch(PRODUCTS_JSON);
  const base = await resp.json();
  const admin = readJSON(ADMIN_PRODUCTS_KEY) || [];
  // merge: admin products may override by id
  const merged = [...base];
  const baseIds = new Set(base.map(p=>p.id));
  for(const ap of admin){
    if(baseIds.has(ap.id)){
      const idx = merged.findIndex(p=>p.id===ap.id);
      if(idx>=0) merged[idx]=ap;
    }else{
      merged.push(ap);
    }
  }
  return merged;
}

async function getProductById(id){
  const all = await loadProducts();
  return all.find(p=>p.id===id);
}

/* --- Cart functions --- */
function getCart(){ return readJSON(CART_KEY) || []; }
function saveCart(cart){ writeJSON(CART_KEY, cart); }
function addToCart(id, qty=1){
  const cart = getCart();
  const existing = cart.find(i=>i.id===id);
  if(existing) existing.qty += qty;
  else cart.push({id, qty});
  saveCart(cart);
}

/* Remove item */
function removeFromCart(id){
  const cart = getCart().filter(i=>i.id!==id);
  saveCart(cart);
}

/* Update quantity */
function updateCartQty(id, qty){
  const cart = getCart();
  const it = cart.find(i=>i.id===id);
  if(!it) return;
  it.qty = Math.max(0, qty);
  const filtered = cart.filter(i=>i.qty>0);
  saveCart(filtered);
}

/* Modify checkoutCart to accept optional customer details and store them with the order */
async function checkoutCart(customer = null){
  const cart = getCart();
  if(cart.length===0) return null;
  const products = await loadProducts();
  let total = 0;
  const items = cart.map(ci=>{
    const p = products.find(x=>x.id===ci.id) || {name:'Unknown', price:0};
    const line = { id:ci.id, name:p.name, qty:ci.qty, price:p.price, subtotal: +(p.price*ci.qty).toFixed(2) };
    total += line.subtotal;
    return line;
  });
  const orders = readJSON(ORDERS_KEY) || [];
  const order = {
    id: 'ord_' + Date.now(),
    date: new Date().toISOString(),
    items,
    total: +total.toFixed(2),
    status: 'Pending',
    customer: customer || null
  };
  orders.unshift(order);
  writeJSON(ORDERS_KEY, orders);
  // clear cart
  localStorage.removeItem(CART_KEY);
  return order;
}

/* --- New: Checkout modal & validation --- */
function createCheckoutModal(){
  // if exists, remove to re-create cleanly
  const existing = document.getElementById('checkoutModalOverlay');
  if(existing) existing.remove();

  const overlay = document.createElement('div');
  overlay.id = 'checkoutModalOverlay';
  overlay.innerHTML = `
    <div class="modal">
      <div class="modal-header">
        <h3>Checkout — Shipping & Payment</h3>
        <button class="modal-close" id="checkoutClose">&times;</button>
      </div>
      <form id="checkoutForm" class="checkout-form">
        <div class="form-row">
          <label>Full name<span class="required">*</span></label>
          <input name="name" type="text" required>
        </div>
        <div class="form-row">
          <label>Email<span class="required">*</span></label>
          <input name="email" type="email" required>
        </div>
        <div class="form-row">
          <label>Phone</label>
          <input name="phone" type="tel">
        </div>
        <div class="form-row">
          <label>Address<span class="required">*</span></label>
          <input name="address" type="text" required>
        </div>
        <div class="form-row two-col">
          <div>
            <label>City<span class="required">*</span></label>
            <input name="city" type="text" required>
          </div>
          <div>
            <label>ZIP / Postal<span class="required">*</span></label>
            <input name="zip" type="text" required>
          </div>
        </div>

        <div class="form-row">
          <label>Payment Method<span class="required">*</span></label>
          <select name="payment" id="paymentMethodSelect" required>
            <option value="">Select...</option>
            <option value="card">Credit / Debit Card</option>
            <option value="paypal">PayPal</option>
            <option value="cod">Cash on Delivery</option>
          </select>
        </div>

        <div class="form-row" id="cardDetailsRow" style="display:none;flex-direction:column;gap:8px;margin-bottom:8px">
          <label style="font-weight:600;margin-bottom:4px">Card Details</label>
          <input name="cardNumber" type="text" maxlength="19" placeholder="Card Number (16 digits)" pattern="[0-9 ]{16,19}">
          <input name="cardName" type="text" placeholder="Name on Card">
          <div style="display:flex;gap:8px">
            <input name="cardExpiry" type="text" maxlength="5" placeholder="MM/YY" style="width:90px">
            <input name="cardCVC" type="text" maxlength="4" placeholder="CVC" style="width:70px">
          </div>
        </div>

        <div class="form-row" style="display:flex;gap:8px;align-items:center;justify-content:flex-end;margin-top:12px">
          <button type="button" class="btn secondary" id="checkoutCancel">Cancel</button>
          <button type="submit" class="btn" id="checkoutSubmit">Place Order</button>
        </div>
      </form>
    </div>
  `;
    // Show/hide card details on payment method change
    const paymentSelect = overlay.querySelector('#paymentMethodSelect');
    const cardDetailsRow = overlay.querySelector('#cardDetailsRow');
    paymentSelect.addEventListener('change', function() {
      if (this.value === 'card') {
        cardDetailsRow.style.display = '';
        cardDetailsRow.querySelector('input[name="cardNumber"]').required = true;
        cardDetailsRow.querySelector('input[name="cardName"]').required = true;
        cardDetailsRow.querySelector('input[name="cardExpiry"]').required = true;
        cardDetailsRow.querySelector('input[name="cardCVC"]').required = true;
      } else {
        cardDetailsRow.style.display = 'none';
        cardDetailsRow.querySelector('input[name="cardNumber"]').required = false;
        cardDetailsRow.querySelector('input[name="cardName"]').required = false;
        cardDetailsRow.querySelector('input[name="cardExpiry"]').required = false;
        cardDetailsRow.querySelector('input[name="cardCVC"]').required = false;
      }
    });
    // If prefilled, show card details if needed
    if (paymentSelect.value === 'card') {
      cardDetailsRow.style.display = '';
    }
  document.body.appendChild(overlay);

  // event handlers
  document.getElementById('checkoutClose').addEventListener('click', ()=>overlay.remove());
  document.getElementById('checkoutCancel').addEventListener('click', ()=>overlay.remove());

  const form = document.getElementById('checkoutForm');

  // prefill from saved customer if present
  const saved = readJSON('promixa_customer') || {};
  for(const key of ['name','email','phone','address','city','zip','payment']){
    if(saved[key] && form.elements[key]) form.elements[key].value = saved[key];
  }

  form.addEventListener('submit', async (e)=>{
    e.preventDefault();
    const formData = new FormData(form);
    const customer = {
      name: formData.get('name').trim(),
      email: formData.get('email').trim(),
      phone: formData.get('phone').trim(),
      address: formData.get('address').trim(),
      city: formData.get('city').trim(),
      zip: formData.get('zip').trim(),
      payment: formData.get('payment')
    };
    // If card, add card details
    if (customer.payment === 'card') {
      customer.cardNumber = (formData.get('cardNumber')||'').replace(/\s+/g,'');
      customer.cardName = formData.get('cardName')||'';
      customer.cardExpiry = formData.get('cardExpiry')||'';
      customer.cardCVC = formData.get('cardCVC')||'';
    }
    const errors = validateCheckout(customer);
    if(errors.length){
      alert('Please fix the following:\n- ' + errors.join('\n- '));
      return;
    }

    // save customer for future pre-fill
    writeJSON('promixa_customer', customer);

    // proceed with checkout
    const order = await checkoutCart(customer);
    if(order){
      overlay.remove();
      alert('Order placed. Order ID: ' + order.id);
      // refresh cart area if on cart page
      if(document.querySelector('#cartContents')){
        renderCart('#cartContents','#cartSummary');
        updateCartCount();
      }
    }else{
      alert('Cart is empty.');
      overlay.remove();
    }
  });
}

/* Basic validation, returns array of error messages */
function validateCheckout(data){
  const errors = [];
  if(!data.name || data.name.length < 2) errors.push('Enter full name');
  if(!data.email || !/^\S+@\S+\.\S+$/.test(data.email)) errors.push('Enter a valid email');
  if(!data.address || data.address.length < 5) errors.push('Enter a valid address');
  if(!data.city) errors.push('Enter a city');
  if(!data.zip || data.zip.length < 3) errors.push('Enter a valid postal code');
  if(!data.payment) errors.push('Select a payment method');
  return errors;
}

/* --- Rendering utilities --- */
function formatPrice(v){ return 'PKR ' + v.toFixed(2); }

/* Render product cards into a container element */
async function renderProductGrid(containerSelector){
  const container = document.querySelector(containerSelector);
  if(!container) return;
  const products = await loadProducts();
  container.innerHTML = '';
  products.forEach(p => {
    const card = document.createElement('div');
    card.className = 'card';
    card.innerHTML = `
      <img src="${p.image}" alt="${p.name}">
      <h3>${p.name}</h3>
      <p class="small-muted">${p.category}</p>
      <div class="meta">
        <div>
          <div class="price">${formatPrice(p.price)}</div>
          <div class="stock">${p.stock>0? p.stock + ' in stock' : 'Out of stock'}</div>
        </div>
      </div>
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:6px">
        <button class="btn small view-details" data-id="${p.id}">View Details</button>
        <button class="btn small secondary add-cart" data-id="${p.id}" ${p.stock===0?'disabled':''}>Add to Cart</button>
      </div>`;
    container.appendChild(card);
  });

  // delegates
  container.querySelectorAll('.view-details').forEach(b=>{
    b.addEventListener('click', e=>{
      const id = e.currentTarget.dataset.id;
      window.location.href = `product.html?id=${id}`;
    });
  });
  container.querySelectorAll('.add-cart').forEach(b=>{
    b.addEventListener('click', e=>{
      const id = e.currentTarget.dataset.id;
      addToCart(id, 1);
      alert('Added to cart');
      updateCartCount();
    });
  });
}

/* Render product detail on product.html */
async function renderProductDetail(containerSelector){
  const container = document.querySelector(containerSelector);
  if(!container) return;
  const qs = new URLSearchParams(window.location.search);
  const id = qs.get('id');
  if(!id){ container.innerHTML = '<p>Product not found.</p>'; return; }
  const p = await getProductById(id);
  if(!p){ container.innerHTML = '<p>Product not found.</p>'; return; }
  container.innerHTML = `
    <div class="product-detail">
      <div class="pd-image"><img src="${p.image}" alt="${p.name}"></div>
      <div class="pd-info">
        <h2>${p.name}</h2>
        <p class="small-muted">${p.category}</p>
        <p style="margin-top:12px">${p.description}</p>
        <div style="margin-top:10px" class="meta">
          <div class="price">${formatPrice(p.price)}</div>
          <div class="stock">${p.stock>0? p.stock + ' in stock' : 'Out of stock'}</div>
        </div>
        <div class="qty">
          <label for="qty">Quantity</label>
          <input id="qty" type="number" min="1" value="1">
        </div>
        <div style="margin-top:12px">
          <button id="addToCartBtn" class="btn"${p.stock===0?' disabled':''}>Add to Cart</button>
          <button id="buyNow" class="btn secondary">Buy Now</button>
        </div>
      </div>
    </div>
  `;
  document.getElementById('addToCartBtn').addEventListener('click', ()=>{
    const qty = parseInt(document.getElementById('qty').value) || 1;
    addToCart(p.id, qty);
    updateCartCount();
    alert('Added to cart');
  });
  document.getElementById('buyNow').addEventListener('click', async ()=>{
    const qty = parseInt(document.getElementById('qty').value) || 1;
    addToCart(p.id, qty);
    const ord = await checkoutCart();
    if(ord){
      alert('Order placed. Order ID: '+ord.id);
      updateCartCount();
      window.location.href = 'cart.html';
    }
  });
}

/* Render cart contents in cart.html */
async function renderCart(containerSelector, summarySelector){
  const container = document.querySelector(containerSelector);
  const summary = document.querySelector(summarySelector);
  if(!container) return;
  const cart = getCart();
  if(cart.length===0){
    container.innerHTML = '<p>Your cart is empty.</p>';
    if(summary) summary.innerHTML = '';
    updateCartCount();
    return;
  }
  const products = await loadProducts();
  // build rows
  let html = '<table class="table"><thead><tr><th>Product</th><th>Price</th><th>Qty</th><th>Subtotal</th><th></th></tr></thead><tbody>';
  let total = 0;
  cart.forEach(ci=>{
    const p = products.find(x=>x.id===ci.id) || {name:'Unknown', price:0, image:''};
    const subtotal = +(ci.qty * p.price).toFixed(2);
    total += subtotal;
    html += `<tr data-id="${ci.id}">
      <td style="min-width:220px;display:flex;gap:8px;align-items:center">
        <img src="${p.image}" alt="${p.name}" style="width:60px;height:50px;object-fit:cover;border-radius:6px">
        <div>
          <div style="font-weight:700">${p.name}</div>
          <div class="small-muted">${p.category || ''}</div>
        </div>
      </td>
      <td>${formatPrice(p.price)}</td>
      <td><input class="cart-qty" type="number" min="1" value="${ci.qty}" style="width:70px;padding:6px;border-radius:6px;border:1px solid #e6eef8"></td>
      <td class="subtotal">${formatPrice(subtotal)}</td>
      <td><button class="btn small secondary remove-item">Remove</button></td>
    </tr>`;
  });
  html += '</tbody></table>';
  container.innerHTML = html;
  if(summary) summary.innerHTML = `<div style="text-align:right"><strong>Total: ${formatPrice(total)}</strong><div style="margin-top:8px"><button id="checkoutBtn" class="btn">Checkout</button></div></div>`;
  // events
  container.querySelectorAll('.remove-item').forEach(btn=>{
    btn.addEventListener('click', e=>{
      const id = e.currentTarget.closest('tr').dataset.id;
      removeFromCart(id);
      renderCart(containerSelector, summarySelector);
      updateCartCount();
    });
  });
  container.querySelectorAll('.cart-qty').forEach(inp=>{
    inp.addEventListener('change', e=>{
      const tr = e.currentTarget.closest('tr');
      const id = tr.dataset.id;
      const qty = parseInt(e.currentTarget.value) || 1;
      updateCartQty(id, qty);
      renderCart(containerSelector, summarySelector);
      updateCartCount();
    });
  });
  const checkout = document.getElementById('checkoutBtn');
  if(checkout){
    checkout.addEventListener('click', ()=>{
      createCheckoutModal();
    });
  }
}

/* Update cart count in navbar */
function updateCartCount(){
  const cart = getCart();
  const el = document.querySelector('#navCartCount');
  const total = cart.reduce((s,i)=>s+i.qty,0);
  if(el) el.textContent = total>0? `Cart (${total})` : 'Cart';
}

/* --- Admin functions (client-side) --- */
function getAdminProducts(){ return readJSON(ADMIN_PRODUCTS_KEY) || []; }
function saveAdminProducts(list){ writeJSON(ADMIN_PRODUCTS_KEY, list); }

/* Add new admin product (generate id) */
function addAdminProduct(data){
  const list = getAdminProducts();
  const id = 'adm_' + Date.now();
  const p = Object.assign({id}, data);
  list.unshift(p);
  saveAdminProducts(list);
  return p;
}

/* Remove admin product by id */
function removeAdminProduct(id){
  const list = getAdminProducts().filter(p=>p.id!==id);
  saveAdminProducts(list);
}

/* Render admin product table and orders */
async function renderAdminProductTable(tableSelector){
  const table = document.querySelector(tableSelector);
  if(!table) return;
  const products = await loadProducts();
  let html = '<table class="table"><thead><tr><th>ID</th><th>Name</th><th>Category</th><th>Price</th><th>Stock</th><th></th></tr></thead><tbody>';
  products.forEach(p=>{
    html += `<tr>
      <td style="font-size:12px">${p.id}</td>
      <td>${p.name}</td>
      <td>${p.category}</td>
      <td>${formatPrice(p.price)}</td>
      <td>${p.stock}</td>
      <td>
        ${p.id.startsWith('adm_') ? `<button class="btn small remove-admin" data-id="${p.id}">Remove</button>` : ''}
      </td>
    </tr>`;
  });
  html += '</tbody></table>';
  table.innerHTML = html;
  table.querySelectorAll('.remove-admin').forEach(b=>{
    b.addEventListener('click', e=>{
      const id = e.currentTarget.dataset.id;
      if(confirm('Remove admin-added product '+id+'?')){
        removeAdminProduct(id);
        renderAdminProductTable(tableSelector);
      }
    });
  });
}

/* Render orders table */
function renderOrders(tableSelector){
  const table = document.querySelector(tableSelector);
  if(!table) return;
  const orders = readJSON(ORDERS_KEY) || [];
  if(orders.length===0){
    table.innerHTML = '<p>No orders yet.</p>';
    return;
  }
  let html = '<table class="table"><thead><tr><th>Order ID</th><th>Date</th><th>Items</th><th>Total</th><th>Status</th><th></th></tr></thead><tbody>';
  orders.forEach(o=>{
    const items = o.items.map(it=>`${it.name} x${it.qty}`).join('<br>');
    html += `<tr>
      <td style="font-size:12px">${o.id}</td>
      <td>${new Date(o.date).toLocaleString()}</td>
      <td>${items}</td>
      <td>${formatPrice(o.total)}</td>
      <td>${o.status}</td>
      <td>${o.status!=='Shipped'? `<button class="btn small ship-order" data-id="${o.id}">Mark Shipped</button>`: ''}</td>
    </tr>`;
  });
  html += '</tbody></table>';
  table.innerHTML = html;
  table.querySelectorAll('.ship-order').forEach(b=>{
    b.addEventListener('click', e=>{
      const id = e.currentTarget.dataset.id;
      const orders = readJSON(ORDERS_KEY) || [];
      const ord = orders.find(x=>x.id===id);
      if(ord){ ord.status = 'Shipped'; writeJSON(ORDERS_KEY, orders); renderOrders(tableSelector); }
    });
  });
}

/* --- New: Checkout modal & validation --- */
function createCheckoutModal(){
  // if exists, remove to re-create cleanly
  const existing = document.getElementById('checkoutModalOverlay');
  if(existing) existing.remove();

  const overlay = document.createElement('div');
  overlay.id = 'checkoutModalOverlay';
  overlay.innerHTML = `
    <div class="modal">
      <div class="modal-header">
        <h3>Checkout — Shipping & Payment</h3>
        <button class="modal-close" id="checkoutClose">&times;</button>
      </div>
      <form id="checkoutForm" class="checkout-form">
        <div class="form-row">
          <label>Full name<span class="required">*</span></label>
          <input name="name" type="text" required>
        </div>
        <div class="form-row">
          <label>Email<span class="required">*</span></label>
          <input name="email" type="email" required>
        </div>
        <div class="form-row">
          <label>Phone</label>
          <input name="phone" type="tel">
        </div>
        <div class="form-row">
          <label>Address<span class="required">*</span></label>
          <input name="address" type="text" required>
        </div>
        <div class="form-row two-col">
          <div>
            <label>City<span class="required">*</span></label>
            <input name="city" type="text" required>
          </div>
          <div>
            <label>ZIP / Postal<span class="required">*</span></label>
            <input name="zip" type="text" required>
          </div>
        </div>

        <div class="form-row">
          <label>Payment Method<span class="required">*</span></label>
          <select name="payment" required>
            <option value="">Select...</option>
            <option value="card">Credit / Debit Card</option>
            <option value="paypal">PayPal</option>
            <option value="cod">Cash on Delivery</option>
          </select>
        </div>

        <div class="form-row" style="display:flex;gap:8px;align-items:center;justify-content:flex-end;margin-top:12px">
          <button type="button" class="btn secondary" id="checkoutCancel">Cancel</button>
          <button type="submit" class="btn" id="checkoutSubmit">Place Order</button>
        </div>
      </form>
    </div>
  `;
  document.body.appendChild(overlay);

  // event handlers
  document.getElementById('checkoutClose').addEventListener('click', ()=>overlay.remove());
  document.getElementById('checkoutCancel').addEventListener('click', ()=>overlay.remove());

  const form = document.getElementById('checkoutForm');

  // prefill from saved customer if present
  const saved = readJSON('promixa_customer') || {};
  for(const key of ['name','email','phone','address','city','zip','payment']){
    if(saved[key] && form.elements[key]) form.elements[key].value = saved[key];
  }

  form.addEventListener('submit', async (e)=>{
    e.preventDefault();
    const formData = new FormData(form);
    const customer = {
      name: formData.get('name').trim(),
      email: formData.get('email').trim(),
      phone: formData.get('phone').trim(),
      address: formData.get('address').trim(),
      city: formData.get('city').trim(),
      zip: formData.get('zip').trim(),
      payment: formData.get('payment')
    };
    const errors = validateCheckout(customer);
    if(errors.length){
      alert('Please fix the following:\n- ' + errors.join('\n- '));
      return;
    }

    // save customer for future pre-fill
    writeJSON('promixa_customer', customer);

    // proceed with checkout
    const order = await checkoutCart(customer);
    if(order){
      overlay.remove();
      alert('Order placed. Order ID: ' + order.id);
      // refresh cart area if on cart page
      if(document.querySelector('#cartContents')){
        renderCart('#cartContents','#cartSummary');
        updateCartCount();
      }
    }else{
      alert('Cart is empty.');
      overlay.remove();
    }
  });
}

/* Basic validation, returns array of error messages */
function validateCheckout(data){
  const errors = [];
  if(!data.name || data.name.length < 2) errors.push('Enter full name');
  if(!data.email || !/^\S+@\S+\.\S+$/.test(data.email)) errors.push('Enter a valid email');
  if(!data.address || data.address.length < 5) errors.push('Enter a valid address');
  if(!data.city) errors.push('Enter a city');
  if(!data.zip || data.zip.length < 3) errors.push('Enter a valid postal code');
  if(!data.payment) errors.push('Select a payment method');
  return errors;
}

/* --- Rendering utilities --- */
function formatPrice(v){ return 'PKR ' + v.toFixed(2); }

/* Render product cards into a container element */
async function renderProductGrid(containerSelector){
  const container = document.querySelector(containerSelector);
  if(!container) return;
  const products = await loadProducts();
  container.innerHTML = '';
  products.forEach(p => {
    const card = document.createElement('div');
    card.className = 'card';
    card.innerHTML = `
      <img src="${p.image}" alt="${p.name}">
      <h3>${p.name}</h3>
      <p class="small-muted">${p.category}</p>
      <div class="meta">
        <div>
          <div class="price">${formatPrice(p.price)}</div>
          <div class="stock">${p.stock>0? p.stock + ' in stock' : 'Out of stock'}</div>
        </div>
      </div>
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:6px">
        <button class="btn small view-details" data-id="${p.id}">View Details</button>
        <button class="btn small secondary add-cart" data-id="${p.id}" ${p.stock===0?'disabled':''}>Add to Cart</button>
      </div>`;
    container.appendChild(card);
  });

  // delegates
  container.querySelectorAll('.view-details').forEach(b=>{
    b.addEventListener('click', e=>{
      const id = e.currentTarget.dataset.id;
      window.location.href = `product.html?id=${id}`;
    });
  });
  container.querySelectorAll('.add-cart').forEach(b=>{
    b.addEventListener('click', e=>{
      const id = e.currentTarget.dataset.id;
      addToCart(id, 1);
      alert('Added to cart');
      updateCartCount();
    });
  });
}

/* Render product detail on product.html */
async function renderProductDetail(containerSelector){
  const container = document.querySelector(containerSelector);
  if(!container) return;
  const qs = new URLSearchParams(window.location.search);
  const id = qs.get('id');
  if(!id){ container.innerHTML = '<p>Product not found.</p>'; return; }
  const p = await getProductById(id);
  if(!p){ container.innerHTML = '<p>Product not found.</p>'; return; }
  container.innerHTML = `
    <div class="product-detail">
      <div class="pd-image"><img src="${p.image}" alt="${p.name}"></div>
      <div class="pd-info">
        <h2>${p.name}</h2>
        <p class="small-muted">${p.category}</p>
        <p style="margin-top:12px">${p.description}</p>
        <div style="margin-top:10px" class="meta">
          <div class="price">${formatPrice(p.price)}</div>
          <div class="stock">${p.stock>0? p.stock + ' in stock' : 'Out of stock'}</div>
        </div>
        <div class="qty">
          <label for="qty">Quantity</label>
          <input id="qty" type="number" min="1" value="1">
        </div>
        <div style="margin-top:12px">
          <button id="addToCartBtn" class="btn"${p.stock===0?' disabled':''}>Add to Cart</button>
          <button id="buyNow" class="btn secondary">Buy Now</button>
        </div>
      </div>
    </div>
  `;
  document.getElementById('addToCartBtn').addEventListener('click', ()=>{
    const qty = parseInt(document.getElementById('qty').value) || 1;
    addToCart(p.id, qty);
    updateCartCount();
    alert('Added to cart');
  });
  document.getElementById('buyNow').addEventListener('click', async ()=>{
    const qty = parseInt(document.getElementById('qty').value) || 1;
    addToCart(p.id, qty);
    const ord = await checkoutCart();
    if(ord){
      alert('Order placed. Order ID: '+ord.id);
      updateCartCount();
      window.location.href = 'cart.html';
    }
  });
}

/* Render cart contents in cart.html */
async function renderCart(containerSelector, summarySelector){
  const container = document.querySelector(containerSelector);
  const summary = document.querySelector(summarySelector);
  if(!container) return;
  const cart = getCart();
  if(cart.length===0){
    container.innerHTML = '<p>Your cart is empty.</p>';
    if(summary) summary.innerHTML = '';
    updateCartCount();
    return;
  }
  const products = await loadProducts();
  // build rows
  let html = '<table class="table"><thead><tr><th>Product</th><th>Price</th><th>Qty</th><th>Subtotal</th><th></th></tr></thead><tbody>';
  let total = 0;
  cart.forEach(ci=>{
    const p = products.find(x=>x.id===ci.id) || {name:'Unknown', price:0, image:''};
    const subtotal = +(ci.qty * p.price).toFixed(2);
    total += subtotal;
    html += `<tr data-id="${ci.id}">
      <td style="min-width:220px;display:flex;gap:8px;align-items:center">
        <img src="${p.image}" alt="${p.name}" style="width:60px;height:50px;object-fit:cover;border-radius:6px">
        <div>
          <div style="font-weight:700">${p.name}</div>
          <div class="small-muted">${p.category || ''}</div>
        </div>
      </td>
      <td>${formatPrice(p.price)}</td>
      <td><input class="cart-qty" type="number" min="1" value="${ci.qty}" style="width:70px;padding:6px;border-radius:6px;border:1px solid #e6eef8"></td>
      <td class="subtotal">${formatPrice(subtotal)}</td>
      <td><button class="btn small secondary remove-item">Remove</button></td>
    </tr>`;
  });
  html += '</tbody></table>';
  container.innerHTML = html;
  if(summary) summary.innerHTML = `<div style="text-align:right"><strong>Total: ${formatPrice(total)}</strong><div style="margin-top:8px"><button id="checkoutBtn" class="btn">Checkout</button></div></div>`;
  // events
  container.querySelectorAll('.remove-item').forEach(btn=>{
    btn.addEventListener('click', e=>{
      const id = e.currentTarget.closest('tr').dataset.id;
      removeFromCart(id);
      renderCart(containerSelector, summarySelector);
      updateCartCount();
    });
  });
  container.querySelectorAll('.cart-qty').forEach(inp=>{
    inp.addEventListener('change', e=>{
      const tr = e.currentTarget.closest('tr');
      const id = tr.dataset.id;
      const qty = parseInt(e.currentTarget.value) || 1;
      updateCartQty(id, qty);
      renderCart(containerSelector, summarySelector);
      updateCartCount();
    });
  });
  const checkout = document.getElementById('checkoutBtn');
  if(checkout){
    checkout.addEventListener('click', ()=>{
      createCheckoutModal();
    });
  }
}

/* Update cart count in navbar */
function updateCartCount(){
  const cart = getCart();
  const el = document.querySelector('#navCartCount');
  const total = cart.reduce((s,i)=>s+i.qty,0);
  if(el) el.textContent = total>0? `Cart (${total})` : 'Cart';
}

/* --- Admin functions (client-side) --- */
function getAdminProducts(){ return readJSON(ADMIN_PRODUCTS_KEY) || []; }
function saveAdminProducts(list){ writeJSON(ADMIN_PRODUCTS_KEY, list); }

/* Add new admin product (generate id) */
function addAdminProduct(data){
  const list = getAdminProducts();
  const id = 'adm_' + Date.now();
  const p = Object.assign({id}, data);
  list.unshift(p);
  saveAdminProducts(list);
  return p;
}

/* Remove admin product by id */
function removeAdminProduct(id){
  const list = getAdminProducts().filter(p=>p.id!==id);
  saveAdminProducts(list);
}

/* Render admin product table and orders */
async function renderAdminProductTable(tableSelector){
  const table = document.querySelector(tableSelector);
  if(!table) return;
  const products = await loadProducts();
  let html = '<table class="table"><thead><tr><th>ID</th><th>Name</th><th>Category</th><th>Price</th><th>Stock</th><th></th></tr></thead><tbody>';
  products.forEach(p=>{
    html += `<tr>
      <td style="font-size:12px">${p.id}</td>
      <td>${p.name}</td>
      <td>${p.category}</td>
      <td>${formatPrice(p.price)}</td>
      <td>${p.stock}</td>
      <td>
        ${p.id.startsWith('adm_') ? `<button class="btn small remove-admin" data-id="${p.id}">Remove</button>` : ''}
      </td>
    </tr>`;
  });
  html += '</tbody></table>';
  table.innerHTML = html;
  table.querySelectorAll('.remove-admin').forEach(b=>{
    b.addEventListener('click', e=>{
      const id = e.currentTarget.dataset.id;
      if(confirm('Remove admin-added product '+id+'?')){
        removeAdminProduct(id);
        renderAdminProductTable(tableSelector);
      }
    });
  });
}

/* Render orders table */
function renderOrders(tableSelector){
  const table = document.querySelector(tableSelector);
  if(!table) return;
  const orders = readJSON(ORDERS_KEY) || [];
  if(orders.length===0){
    table.innerHTML = '<p>No orders yet.</p>';
    return;
  }
  let html = '<table class="table"><thead><tr><th>Order ID</th><th>Date</th><th>Items</th><th>Total</th><th>Status</th><th></th></tr></thead><tbody>';
  orders.forEach(o=>{
    const items = o.items.map(it=>`${it.name} x${it.qty}`).join('<br>');
    html += `<tr>
      <td style="font-size:12px">${o.id}</td>
      <td>${new Date(o.date).toLocaleString()}</td>
      <td>${items}</td>
      <td>${formatPrice(o.total)}</td>
      <td>${o.status}</td>
      <td>${o.status!=='Shipped'? `<button class="btn small ship-order" data-id="${o.id}">Mark Shipped</button>`: ''}</td>
    </tr>`;
  });
  html += '</tbody></table>';
  table.innerHTML = html;
  table.querySelectorAll('.ship-order').forEach(b=>{
    b.addEventListener('click', e=>{
      const id = e.currentTarget.dataset.id;
      const orders = readJSON(ORDERS_KEY) || [];
      const ord = orders.find(x=>x.id===id);
      if(ord){ ord.status = 'Shipped'; writeJSON(ORDERS_KEY, orders); renderOrders(tableSelector); }
    });
  });
}

/* --- New: render a small featured products strip --- */
async function renderFeaturedProducts(containerSelector, count = 4){
  const container = document.querySelector(containerSelector);
  if(!container) return;
  const products = await loadProducts();
  const featured = products.slice(0, count); // simple selection — can be enhanced
  container.innerHTML = '';
  featured.forEach(p=>{
    const node = document.createElement('div');
    node.className = 'featured-card';
    node.innerHTML = `
      <img src="${p.image}" alt="${p.name}">
      <div class="finfo">
        <h4>${p.name}</h4>
        <div class="small-muted">${p.category}</div>
        <div class="price">${formatPrice(p.price)}</div>
      </div>
      <div style="display:flex;flex-direction:column;gap:6px">
        <button class="btn small view-details" data-id="${p.id}">View</button>
        <button class="btn small secondary add-cart" data-id="${p.id}" ${p.stock===0?'disabled':''}>Add</button>
      </div>
    `;
    container.appendChild(node);
  });

  container.querySelectorAll('.view-details').forEach(b=>{
    b.addEventListener('click', e=>{
      const id = e.currentTarget.dataset.id;
      window.location.href = `product.html?id=${id}`;
    });
  });
  container.querySelectorAll('.add-cart').forEach(b=>{
    b.addEventListener('click', e=>{
      const id = e.currentTarget.dataset.id;
      addToCart(id,1);
      alert('Added to cart');
      updateCartCount();
    });
  });
}

/* --- New: render placed orders details modal for admin --- */
function renderPlacedOrdersModal(){
  const orders = readJSON(ORDERS_KEY) || [];
  // remove existing overlay if any
  const existing = document.getElementById('ordersModalOverlay');
  if(existing) existing.remove();

  const overlay = document.createElement('div');
  overlay.id = 'ordersModalOverlay';
  overlay.style.zIndex = 130;
  overlay.innerHTML = `
    <div class="modal" style="max-width:1000px">
      <div class="modal-header">
        <h3>Placed Orders — Details</h3>
        <button class="modal-close" id="ordersClose">&times;</button>
      </div>
      <div class="modal-body" style="max-height:70vh;overflow:auto;padding-top:8px">
        ${orders.length===0 ? '<p class="small-muted">No orders found.</p>' : orders.map(o=>{
          const c = o.customer || {};
          const dt = new Date(o.date).toLocaleString();
          const payment = (c.payment==='cod' ? 'Cash on Delivery' : (c.payment==='card' ? 'MasterCard' : (c.payment==='paypal' ? 'PayPal' : (c.payment || 'N/A'))));
          const tx = o.transactionId || '—';
          const itemsHtml = (o.items || []).map(it=>`
            <tr>
              <td style="min-width:260px">${escapeHtml(it.name)}</td>
              <td style="width:80px;text-align:center">${it.qty}</td>
              <td style="width:110px;text-align:right">${formatPrice(it.price)}</td>
              <td style="width:120px;text-align:right">${formatPrice(it.subtotal)}</td>
            </tr>`).join('');
          return `
            <div class="card" style="margin-bottom:12px;padding:12px">
              <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px">
                <div>
                  <div style="font-weight:700">Order ID: ${o.id}</div>
                  <div class="small-muted">${dt}</div>
                </div>
                <div style="text-align:right">
                  <div style="font-weight:700">${o.status || 'Pending'}</div>
                </div>
              </div>

              <div style="display:grid;grid-template-columns:1fr 320px;gap:12px;margin-top:10px">
                <div>
                  <div style="font-weight:700;margin-bottom:6px">Customer</div>
                  <div class="small-muted"><strong>Name:</strong> ${escapeHtml(c.name || 'N/A')}</div>
                  <div class="small-muted"><strong>Email:</strong> ${escapeHtml(c.email || 'N/A')}</div>
                  <div class="small-muted"><strong>Phone:</strong> ${escapeHtml(c.phone || 'N/A')}</div>
                  <div class="small-muted" style="margin-top:8px"><strong>Delivery Address:</strong><br>${escapeHtml((c.address||'') + (c.city?(', ' + c.city):'') + (c.zip?(', ' + c.zip):''))}</div>
                </div>

                <div>
                  <div style="font-weight:700;margin-bottom:6px">Payment & Transaction</div>
                  <div class="small-muted"><strong>Method:</strong> ${payment}</div>
                  <div class="small-muted"><strong>Transaction ID:</strong> ${escapeHtml(tx)}</div>
                  <div style="margin-top:12px;text-align:right">
                    ${o.status!=='Shipped' ? `<button class="btn small ship-order" data-id="${o.id}">Mark Shipped</button>` : `<span class="small-muted">Shipped</span>`}
                  </div>
                </div>
              </div>

              <div style="margin-top:12px">
                <div style="font-weight:700;margin-bottom:8px">Ordered Products</div>
                <table class="table" style="width:100%;border-collapse:collapse">
                  <thead><tr><th>Product</th><th style="text-align:center">Qty</th><th style="text-align:right">Unit</th><th style="text-align:right">Subtotal</th></tr></thead>
                  <tbody>${itemsHtml}</tbody>
                  <tfoot><tr><td></td><td></td><td style="text-align:right;font-weight:700">Total:</td><td style="text-align:right;font-weight:700">${formatPrice(o.total||0)}</td></tr></tfoot>
                </table>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;
  document.body.appendChild(overlay);

  // close handlers
  document.getElementById('ordersClose').addEventListener('click', ()=>overlay.remove());

  // ship order handlers (delegated)
  overlay.querySelectorAll('.ship-order').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      const id = btn.dataset.id;
      const ordersList = readJSON(ORDERS_KEY) || [];
      const ord = ordersList.find(x=>x.id===id);
      if(!ord) return alert('Order not found');
      if(!confirm('Mark order ' + id + ' as Shipped?')) return;
      ord.status = 'Shipped';
      writeJSON(ORDERS_KEY, ordersList);
      // refresh modal contents
      overlay.remove();
      renderPlacedOrdersModal();
    });
  });
}

/* Optional: try fetching orders from server endpoint; return array of orders or fall back to local storage */
async function fetchOrdersFromServer(){
  try{
    const resp = await fetch(ORDERS_API_URL, { method: 'GET', headers: { 'Accept':'application/json' } });
    if(!resp.ok) throw new Error('Network response was not ok');
    const data = await resp.json();
    if(Array.isArray(data)) return data;
  }catch(e){
    // fallback to local cache
  }
  return readJSON(ORDERS_KEY) || [];
}

/* Render placed orders into the given container */
async function renderPlacedOrdersPage(containerSelector){
  const container = document.querySelector(containerSelector);
  if(!container) return;
  container.innerHTML = `<p class="small-muted">Loading orders…</p>`;
  const orders = await fetchOrdersFromServer();
  if(!orders || orders.length===0){
    container.innerHTML = `<p class="small-muted">No orders found.</p>`;
    return;
  }

  // build a responsive table
  let html = `<table class="table" aria-label="Placed orders table"><thead><tr>
    <th>Order ID</th><th>Customer</th><th>Contact</th><th>Address</th><th>Items</th><th>Payment</th><th>Date</th><th>Status</th><th></th>
  </tr></thead><tbody>`;

  orders.forEach(o=>{
    const c = o.customer || {};
    const itemsSummary = (o.items||[]).map(it=>`${escapeHtml(it.name)} x${it.qty}`).slice(0,3).join('<br>') + ((o.items && o.items.length>3)? '<br>…':'');
    const payment = (c.payment==='cod' ? 'Cash on Delivery' : (c.payment==='card' ? 'MasterCard' : (c.payment==='paypal' ? 'PayPal' : (c.payment||'N/A'))));
    const dt = new Date(o.date).toLocaleString();
    html += `<tr data-id="${escapeHtml(o.id)}">
      <td style="font-size:12px">${escapeHtml(o.id)}</td>
      <td>${escapeHtml(c.name||'N/A')}</td>
      <td>${escapeHtml(c.email||'')}<br>${escapeHtml(c.phone||'')}</td>
      <td>${escapeHtml((c.address||'') + (c.city?(', ' + c.city):'') + (c.zip?(', ' + c.zip):''))}</td>
      <td>${itemsSummary}</td>
      <td>${escapeHtml(payment)}</td>
      <td>${dt}</td>
      <td>${escapeHtml(o.status||'Pending')}</td>
      <td style="text-align:right"><button class="btn small view-order" data-id="${escapeHtml(o.id)}">View Details</button></td>
    </tr>`;
  });

  html += '</tbody></table>';
  container.innerHTML = html;

  // attach view details handlers
  container.querySelectorAll('.view-order').forEach(b=>{
    b.addEventListener('click', async (e)=>{
      const id = e.currentTarget.dataset.id;
      // try to find order from server cache
      const ordersList = await fetchOrdersFromServer();
      const ord = ordersList.find(x=>x.id===id) || (readJSON(ORDERS_KEY)||[]).find(x=>x.id===id);
      if(!ord) return alert('Order not found');
      renderOrderDetailsModal(ord, async (updatedOrder)=>{
        // update local cache and re-render table when order updated (e.g., status change)
        const local = readJSON(ORDERS_KEY) || [];
        const idx = local.findIndex(x=>x.id===updatedOrder.id);
        if(idx>=0) local[idx]=updatedOrder; else local.unshift(updatedOrder);
        writeJSON(ORDERS_KEY, local);
        // re-render
        renderPlacedOrdersPage(containerSelector);
      });
    });
  });
}

/* Render order details in a modal with action buttons (mark shipped etc.) */
function renderOrderDetailsModal(order, onUpdate){
  // remove any existing
  const existing = document.getElementById('orderDetailsOverlay');
  if(existing) existing.remove();

  const overlay = document.createElement('div');
  overlay.id = 'orderDetailsOverlay';
  overlay.innerHTML = `
    <div class="modal" style="max-width:900px">
      <div class="modal-header">
        <h3>Order Details — ${escapeHtml(order.id)}</h3>
        <button class="modal-close" id="orderDetailsClose">&times;</button>
      </div>
      <div style="padding:6px 0;max-height:70vh;overflow:auto">
        <div style="display:flex;gap:12px;justify-content:space-between;align-items:flex-start">
          <div>
            <div style="font-weight:700">Customer</div>
            <div class="small-muted">${escapeHtml((order.customer && order.customer.name) || 'N/A')}</div>
            <div class="small-muted">${escapeHtml((order.customer && order.customer.email) || '')}</div>
            <div class="small-muted">${escapeHtml((order.customer && order.customer.phone) || '')}</div>
            <div style="margin-top:8px" class="small-muted"><strong>Address:</strong><br>${escapeHtml(((order.customer&&order.customer.address)||'') + (order.customer&&order.customer.city?(', '+order.customer.city):'') + (order.customer&&order.customer.zip?(', '+order.customer.zip):''))}</div>
          </div>
          <div style="text-align:right">
            <div class="small-muted">Date</div>
            <div style="font-weight:700">${new Date(order.date).toLocaleString()}</div>
            <div style="margin-top:8px" class="small-muted">Payment</div>
            <div class="small-muted">${escapeHtml(((order.customer&&order.customer.payment)==='cod')?'Cash on Delivery':((order.customer&&order.customer.payment)==='card'?'MasterCard':(order.customer&&order.customer.payment||'N/A')))}</div>
            <div style="margin-top:6px" class="small-muted"><strong>Transaction:</strong> ${escapeHtml(order.transactionId || '—')}</div>
            <div style="margin-top:12px">
              ${order.status!=='Shipped' ? `<button class="btn small ship-order" data-id="${escapeHtml(order.id)}">Mark Shipped</button>` : `<button class="btn small secondary" disabled>Shipped</button>`}
            </div>
          </div>
        </div>

        <div style="margin-top:12px">
          <div style="font-weight:700;margin-bottom:8px">Ordered Products</div>
          <table class="table"><thead><tr><th>Product</th><th style="text-align:center">Qty</th><th style="text-align:right">Unit</th><th style="text-align:right">Subtotal</th></tr></thead>
            <tbody>
              ${(order.items||[]).map(it=>`<tr><td>${escapeHtml(it.name)}</td><td style="text-align:center">${it.qty}</td><td style="text-align:right">${formatPrice(it.price)}</td><td style="text-align:right">${formatPrice(it.subtotal)}</td></tr>`).join('')}
            </tbody>
            <tfoot><tr><td></td><td></td><td style="text-align:right;font-weight:700">Total:</td><td style="text-align:right;font-weight:700">${formatPrice(order.total||0)}</td></tr></tfoot>
          </table>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);

  // handlers
  document.getElementById('orderDetailsClose').addEventListener('click', ()=>overlay.remove());

  overlay.querySelectorAll('.ship-order').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      if(!confirm('Mark order ' + order.id + ' as Shipped?')) return;
      order.status = 'Shipped';
      // update local storage and optionally call backend here.
      const ordersLocal = readJSON(ORDERS_KEY) || [];
      const idx = ordersLocal.findIndex(x=>x.id===order.id);
      if(idx>=0) ordersLocal[idx]=order; else ordersLocal.unshift(order);
      writeJSON(ORDERS_KEY, ordersLocal);
      if(typeof onUpdate === 'function') onUpdate(order);
      overlay.remove();
      alert('Order marked as Shipped.');
    });
  });
}

/* Hook the dashboard Placed Orders button on DOMContentLoaded */
document.addEventListener('DOMContentLoaded', ()=>{
  // universal cart count update
  updateCartCount();

  // index product grid
  if(document.querySelector('#productGrid')){
    renderProductGrid('#productGrid');
  }

  // new: featured products strip on index
  if(document.querySelector('#featuredProducts')){
    renderFeaturedProducts('#featuredProducts', 4);
  }

  // product detail
  if(document.querySelector('#productDetail')){
    renderProductDetail('#productDetail');
  }
  // cart page
  if(document.querySelector('#cartContents')){
    renderCart('#cartContents','#cartSummary');
  }
  // admin page hooks
  if(document.querySelector('#adminAddForm')){
    // add product form
    const form = document.querySelector('#adminAddForm');
    form.addEventListener('submit', e=>{
      e.preventDefault();
      const fd = new FormData(form);
      const data = {
        name: fd.get('name'),
        category: fd.get('category'),
        price: parseFloat(fd.get('price')) || 0,
        description: fd.get('description'),
        image: fd.get('image') || 'images/placeholder.jpg',
        stock: parseInt(fd.get('stock')) || 0
      };
      const p = addAdminProduct(data);
      alert('Product added: ' + p.id);
      form.reset();
      renderAdminProductTable('#adminProductsTable');
    });
    // initial render
    renderAdminProductTable('#adminProductsTable');
    renderOrders('#adminOrdersTable');
  }
  const placedBtn = document.getElementById('viewPlacedOrdersBtn');
  if(placedBtn){
    placedBtn.addEventListener('click', (e)=>{
      e.preventDefault();
      renderPlacedOrdersModal();
    });
  }
  if(document.querySelector('#placedOrdersTable')){
    renderPlacedOrdersPage('#placedOrdersTable');
  }
});

/* Sidebar toggle (mobile) */
document.addEventListener('DOMContentLoaded', ()=>{
  const toggle = document.getElementById('sidebarToggle');
  if(!toggle) return;
  // create overlay element once
  let overlay = document.querySelector('.sidebar-overlay');
  if(!overlay){
    overlay = document.createElement('div');
    overlay.className = 'sidebar-overlay';
    document.body.appendChild(overlay);
  }

  function openSidebar(){
    document.body.classList.add('sidebar-open');
    toggle.setAttribute('aria-expanded','true');
  }
  function closeSidebar(){
    document.body.classList.remove('sidebar-open');
    toggle.setAttribute('aria-expanded','false');
  }

  toggle.addEventListener('click', ()=> {
    if(document.body.classList.contains('sidebar-open')) closeSidebar();
    else openSidebar();
  });

  overlay.addEventListener('click', closeSidebar);

  // close on Escape
  document.addEventListener('keydown', (e)=>{
    if(e.key === 'Escape' && document.body.classList.contains('sidebar-open')) closeSidebar();
  });

  // close sidebar when any sidebar nav item is clicked (mobile)
  document.querySelectorAll('.admin-sidebar .sb-item').forEach(b=>{
    b.addEventListener('click', ()=> {
      if(window.innerWidth <= 900) closeSidebar();
    });
  });
});

// Add this near the DOMContentLoaded event handler
function initSlideshow() {
  const slideshow = document.querySelector('.slides');
  if (!slideshow) return;

  const slides = slideshow.querySelectorAll('.slide');
  const dots = document.querySelectorAll('.dot');
  const prevBtn = document.querySelector('.slide-nav.prev');
  const nextBtn = document.querySelector('.slide-nav.next');
  let currentSlide = 0;
  let slideInterval;

  function showSlide(index) {
    slides.forEach(slide => slide.classList.remove('active'));
    dots.forEach(dot => dot.classList.remove('active'));
    
    currentSlide = (index + slides.length) % slides.length;
    slides[currentSlide].classList.add('active');
    dots[currentSlide].classList.add('active');
  }

  function nextSlide() {
    showSlide(currentSlide + 1);
  }

  function startAutoplay() {
    if (slideInterval) clearInterval(slideInterval);
    slideInterval = setInterval(nextSlide, 5000);
  }

  // Event listeners
  prevBtn?.addEventListener('click', () => {
    showSlide(currentSlide - 1);
    startAutoplay();
  });

  nextBtn?.addEventListener('click', () => {
    showSlide(currentSlide + 1);
    startAutoplay();
  });

  dots.forEach((dot, index) => {
    dot.addEventListener('click', () => {
      showSlide(index);
      startAutoplay();
    });
  });

  // Start autoplay
  startAutoplay();
}

document.addEventListener('DOMContentLoaded', () => {
  // ...existing DOMContentLoaded code...
  initSlideshow();
});

// Shuffled slideshow for hero (banner2 / banner3)
(function(){
  function shuffleArray(a){
    for(let i=a.length-1;i>0;i--){
      const j = Math.floor(Math.random()*(i+1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function initShuffledSlideshow({interval=5000} = {}){
    const banner = document.querySelector('.hero-banner');
    if(!banner) return;
    const slidesContainer = banner.querySelector('.slides');
    const slides = Array.from(slidesContainer.querySelectorAll('.slide'));
    if(slides.length <= 1) return;

    // shuffle initial order (DOM)
    const order = shuffleArray(slides.slice());
    order.forEach(el => slidesContainer.appendChild(el));

    // rebuild slide list & dots
    const rebuild = () => {
      const s = Array.from(slidesContainer.querySelectorAll('.slide'));
      const dotsWrap = banner.querySelector('.slide-dots');
      dotsWrap.innerHTML = '';
      s.forEach((_, idx) => {
        const btn = document.createElement('button');
        btn.className = 'dot' + (idx===0? ' active':'');
        btn.dataset.index = idx;
        btn.setAttribute('role','tab');
        btn.setAttribute('aria-selected', idx===0 ? 'true':'false');
        dotsWrap.appendChild(btn);
      });
      return s;
    };

    let current = 0;
    let list = rebuild();
    function show(idx){
      list.forEach((el,i)=>{
        if(i===idx){ el.setAttribute('data-active','true'); }
        else { el.removeAttribute('data-active'); }
      });
      const dots = banner.querySelectorAll('.dot');
      dots.forEach(d => { d.classList.toggle('active', Number(d.dataset.index) === idx); d.setAttribute('aria-selected', Number(d.dataset.index)===idx ? 'true':'false'); });
      current = idx;
    }

    function next(){ show((current + 1) % list.length); }
    function prev(){ show((current - 1 + list.length) % list.length); }

    // controls
    banner.querySelector('.slide-nav.next')?.addEventListener('click', ()=>{ next(); startAuto(); });
    banner.querySelector('.slide-nav.prev')?.addEventListener('click', ()=>{ prev(); startAuto(); });

    banner.addEventListener('click', (e)=>{
      const dot = e.target.closest('.dot');
      if(dot) { show(Number(dot.dataset.index)); startAuto(); }
    });

    // pause on hover / touch
    let timer = null;
    function startAuto(){ stopAuto(); timer = setInterval(next, interval); }
    function stopAuto(){ if(timer){ clearInterval(timer); timer = null; } }

    banner.addEventListener('mouseenter', stopAuto);
    banner.addEventListener('mouseleave', startAuto);
    banner.addEventListener('touchstart', stopAuto, {passive:true});
    banner.addEventListener('touchend', startAuto, {passive:true});

    // initial
    show(0);
    startAuto();

    // handle window resize to ensure images still cover (CSS handles object-fit)
  }

  document.addEventListener('DOMContentLoaded', ()=>{
    try{ initShuffledSlideshow({ interval: 5000 }); }catch(e){ /* silent */ }
  });
})();

/* Utility: Fisher-Yates shuffle */
function shuffleArray(arr){
  for(let i = arr.length - 1; i > 0; i--){
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/* FLIP animation to reorder children smoothly */
function flipReorder(container, newOrder){
  // record first positions
  const children = Array.from(container.children);
  const firstRects = new Map();
  children.forEach(el => firstRects.set(el, el.getBoundingClientRect()));

  // apply new DOM order
  newOrder.forEach(node => container.appendChild(node));

  // record last positions and invert
  children.forEach(el => {
    const first = firstRects.get(el);
    const last = el.getBoundingClientRect();
    const dx = first.left - last.left;
    const dy = first.top - last.top;
    if(dx || dy){
      el.style.transform = `translate(${dx}px, ${dy}px)`;
      el.classList.add('is-moving');
      requestAnimationFrame(()=>{
        el.style.transition = 'transform 520ms cubic-bezier(.2,.9,.2,1)';
        el.style.transform = '';
      });
      // cleanup after animation
      el.addEventListener('transitionend', function te(){
        el.classList.remove('is-moving');
        el.style.transition = '';
        el.style.transform = '';
        el.removeEventListener('transitionend', te);
      });
    }
  });
}

/* Initialize periodic shuffle for featured-row */
function initFeaturedShuffle(containerSelector = '#featuredProducts', interval = 7000){
  const container = document.querySelector(containerSelector);
  if(!container) return;

  // ensure dots exist for visual pop when reordering
  let timer = null;

  function doShuffle(){
    const nodes = Array.from(container.querySelectorAll('.featured-card'));
    if(nodes.length <= 1) return;
    // Randomly decide new order
    const shuffled = shuffleArray(nodes.slice());
    // small visual kick for a few items
    const sample = shuffled.slice(0, Math.min(3, shuffled.length));
    sample.forEach(n => n.classList.add('shuffle-pop'));
    // perform FLIP reorder
    flipReorder(container, shuffled);
    // remove pop after a short delay
    setTimeout(()=> sample.forEach(n => n.classList.remove('shuffle-pop')), 700);
  }

  function start(){
    stop();
    timer = setInterval(doShuffle, interval);
  }
  function stop(){
    if(timer){ clearInterval(timer); timer = null; }
  }

  // pause on hover to let user interact
  container.addEventListener('mouseenter', stop);
  container.addEventListener('mouseleave', start);

  // start automatically
  start();

  // return stop/start handle if needed
  return { start, stop };
}



/* --- Render order tracking for customers (trackorder.html) --- */
async function renderTrackOrder(containerSelector) {
  const container = document.querySelector(containerSelector);
  if (!container) return;
  // Get order ID from query string
  const qs = new URLSearchParams(window.location.search);
  const orderId = qs.get('id');
  if (!orderId) {
    container.innerHTML = '<p>Please enter your Order ID to track your order.</p>';
    return;
  }
  // Try to fetch from server, fallback to local
  let orders = await fetchOrdersFromServer();
  if (!orders || !orders.length) orders = readJSON(ORDERS_KEY) || [];
  const order = orders.find(o => o.id === orderId);
  if (!order) {
    container.innerHTML = `<p>Order not found. Please check your Order ID.</p>`;
    return;
  }
  const c = order.customer || {};
  const payment = (c.payment === 'cod' ? 'Cash on Delivery' : (c.payment === 'card' ? 'MasterCard' : (c.payment === 'paypal' ? 'PayPal' : (c.payment || 'N/A'))));
  let cardDetails = '';
  if (c.payment === 'card' && c.cardNumber) {
    cardDetails = `<div class="small-muted"><strong>Card Number:</strong> **** **** **** ${c.cardNumber.slice(-4)}</div>`;
    if (c.cardName) cardDetails += `<div class="small-muted"><strong>Name on Card:</strong> ${escapeHtml(c.cardName)}</div>`;
  }
  container.innerHTML = `
    <div class="card" style="max-width:600px;margin:auto;padding:18px">
      <h3>Order Tracking</h3>
      <div style="margin-bottom:10px"><strong>Order ID:</strong> ${escapeHtml(order.id)}</div>
      <div class="small-muted">Placed: ${new Date(order.date).toLocaleString()}</div>
      <div style="margin-top:12px"><strong>Status:</strong> <span style="font-weight:700">${escapeHtml(order.status || 'Pending')}</span></div>
      <div style="margin-top:12px"><strong>Customer Details</strong></div>
      <div class="small-muted">Name: ${escapeHtml(c.name || 'N/A')}</div>
      <div class="small-muted">Email: ${escapeHtml(c.email || '')}</div>
      <div class="small-muted">Phone: ${escapeHtml(c.phone || '')}</div>
      <div class="small-muted">Address: ${escapeHtml((c.address||'') + (c.city?(', ' + c.city):'') + (c.zip?(', ' + c.zip):''))}</div>
      <div style="margin-top:12px"><strong>Payment Method:</strong> ${escapeHtml(payment)}</div>
      ${cardDetails}
      <div style="margin-top:12px"><strong>Ordered Products</strong></div>
      <ul style="padding-left:18px">${(order.items||[]).map(it=>`<li>${escapeHtml(it.name)} x${it.qty} (${formatPrice(it.price)})</li>`).join('')}</ul>
      <div style="margin-top:12px;font-weight:700">Total: ${formatPrice(order.total||0)}</div>
    </div>
  `;
}

// --- Enhance admin modal to show MasterCard details if payment is by card ---
// Update renderOrderDetailsModal to show card details if present
const origRenderOrderDetailsModal = renderOrderDetailsModal;
renderOrderDetailsModal = function(order, onUpdate) {
  // remove any existing
  const existing = document.getElementById('orderDetailsOverlay');
  if(existing) existing.remove();

  const c = order.customer || {};
  const payment = (c.payment === 'cod' ? 'Cash on Delivery' : (c.payment === 'card' ? 'MasterCard' : (c.payment === 'paypal' ? 'PayPal' : (c.payment || 'N/A'))));
  let cardDetails = '';
  if (c.payment === 'card' && c.cardNumber) {
    cardDetails = `<div class="small-muted"><strong>Card Number:</strong> **** **** **** ${c.cardNumber.slice(-4)}</div>`;
    if (c.cardName) cardDetails += `<div class="small-muted"><strong>Name on Card:</strong> ${escapeHtml(c.cardName)}</div>`;
  }

  const overlay = document.createElement('div');
  overlay.id = 'orderDetailsOverlay';
  overlay.innerHTML = `
    <div class="modal" style="max-width:900px">
      <div class="modal-header">
        <h3>Order Details — ${escapeHtml(order.id)}</h3>
        <button class="modal-close" id="orderDetailsClose">&times;</button>
      </div>
      <div style="padding:6px 0;max-height:70vh;overflow:auto">
        <div style="display:flex;gap:12px;justify-content:space-between;align-items:flex-start">
          <div>
            <div style="font-weight:700">Customer</div>
            <div class="small-muted">${escapeHtml((c.name) || 'N/A')}</div>
            <div class="small-muted">${escapeHtml((c.email) || '')}</div>
            <div class="small-muted">${escapeHtml((c.phone) || '')}</div>
            <div style="margin-top:8px" class="small-muted"><strong>Address:</strong><br>${escapeHtml((c.address||'') + (c.city?(', '+c.city):'') + (c.zip?(', '+c.zip):''))}</div>
          </div>
          <div style="text-align:right">
            <div class="small-muted">Date</div>
            <div style="font-weight:700">${new Date(order.date).toLocaleString()}</div>
            <div style="margin-top:8px" class="small-muted">Payment</div>
            <div class="small-muted">${escapeHtml(payment)}</div>
            ${cardDetails}
            <div style="margin-top:6px" class="small-muted"><strong>Transaction:</strong> ${escapeHtml(order.transactionId || '—')}</div>
            <div style="margin-top:12px">
              ${order.status!=='Shipped' ? `<button class="btn small ship-order" data-id="${escapeHtml(order.id)}">Mark Shipped</button>` : `<button class="btn small secondary" disabled>Shipped</button>`}
            </div>
          </div>
        </div>

        <div style="margin-top:12px">
          <div style="font-weight:700;margin-bottom:8px">Ordered Products</div>
          <table class="table"><thead><tr><th>Product</th><th style="text-align:center">Qty</th><th style="text-align:right">Unit</th><th style="text-align:right">Subtotal</th></tr></thead>
            <tbody>
              ${(order.items||[]).map(it=>`<tr><td>${escapeHtml(it.name)}</td><td style="text-align:center">${it.qty}</td><td style="text-align:right">${formatPrice(it.price)}</td><td style="text-align:right">${formatPrice(it.subtotal)}</td></tr>`).join('')}
            </tbody>
            <tfoot><tr><td></td><td></td><td style="text-align:right;font-weight:700">Total:</td><td style="text-align:right;font-weight:700">${formatPrice(order.total||0)}</td></tr></tfoot>
          </table>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);

  // handlers
  document.getElementById('orderDetailsClose').addEventListener('click', ()=>overlay.remove());

  overlay.querySelectorAll('.ship-order').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      if(!confirm('Mark order ' + order.id + ' as Shipped?')) return;
      order.status = 'Shipped';
      // update local storage and optionally call backend here.
      const ordersLocal = readJSON(ORDERS_KEY) || [];
      const idx = ordersLocal.findIndex(x=>x.id===order.id);
      if(idx>=0) ordersLocal[idx]=order; else ordersLocal.unshift(order);
      writeJSON(ORDERS_KEY, ordersLocal);
      if(typeof onUpdate === 'function') onUpdate(order);
      overlay.remove();
      alert('Order marked as Shipped.');
    });
  });
};
