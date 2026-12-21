-- ============================================================================
-- SnapOrder — Sample Storefront Seed Data (Idempotent / Safe to Re-Run)
-- Paste into Supabase Dashboard -> SQL Editor and click Run.
-- Seeds 3 stores (2 active, 1 paused), 17 products, 4 offers, 2 campaigns,
-- 17 realistic orders, and 3 loyalty accounts.
-- ============================================================================

-- 1. SHOPS
insert into public.shops (
  id, slug, name, tagline, business_type, theme_color, hero_image_url,
  phone_whatsapp, upi_id, address, is_open, status, plan, table_count, created_at
) values
  (
    '11111111-1111-4111-8111-111111111101',
    'sharma-kirana',
    'Sharma Kirana & Fresh',
    'Daily groceries, farm produce & staples delivered in 25 mins',
    'retail',
    '#0C831F',
    '/images/hero_sharma_kirana_1797788368272.jpg',
    '9876500001',
    'sharmakirana@okaxis',
    'Shop 12, Main Market Road, Sector 14, Gurugram',
    true,
    'active',
    'yearly',
    0,
    now() - interval '90 days'
  ),
  (
    '11111111-1111-4111-8111-111111111102',
    'spice-hub',
    'Spice Hub Kitchen',
    'Wood-fired tandoor, slow curries & saffron dum biryani',
    'restaurant',
    '#C83E2B',
    '/images/hero_spice_hub_1797788368789.jpg',
    '9876500002',
    'spicehub@okhdfcbank',
    '100 Feet Road, Indiranagar, Bengaluru',
    true,
    'active',
    'monthly',
    8,
    now() - interval '62 days'
  ),
  (
    '11111111-1111-4111-8111-111111111103',
    'chai-corner',
    'Chai & Bun Corner',
    'Kulhad masala chai, bun maska & crispy evening snacks',
    'restaurant',
    '#B45309',
    null,
    '9876500003',
    'chaicorner@ybl',
    'FC Road, Shivajinagar, Pune',
    true,
    'paused',
    'trial',
    6,
    now() - interval '18 days'
  )
on conflict (id) do nothing;

-- 2. DELIVERY SETTINGS
insert into public.delivery_settings (
  shop_id, min_order_amount, free_delivery_above, delivery_fee_below_threshold,
  home_delivery_enabled, self_pickup_enabled, dine_in_enabled, estimated_time_minutes
) values
  ('11111111-1111-4111-8111-111111111101', 200, 500, 30, true, true, false, 25),
  ('11111111-1111-4111-8111-111111111102', 250, 450, 40, true, true, true, 30),
  ('11111111-1111-4111-8111-111111111103', 100, 300, 25, true, true, true, 20)
on conflict (shop_id) do nothing;

-- 3. LOYALTY SETTINGS
insert into public.loyalty_settings (
  shop_id, enabled, points_per_100, point_value_inr, min_points_to_redeem, max_redeem_percent
) values
  ('11111111-1111-4111-8111-111111111101', true, 10, 1, 20, 25),
  ('11111111-1111-4111-8111-111111111102', true, 8, 1, 25, 20),
  ('11111111-1111-4111-8111-111111111103', true, 5, 1, 20, 20)
on conflict (shop_id) do nothing;

-- 4. PRODUCTS (17 items across the 3 stores)
insert into public.products (
  id, shop_id, category, name, description, price, unit, image_url, dietary, in_stock, is_bestseller, sort_order
) values
  -- Sharma Kirana & Fresh
  ('22222222-2222-4222-8222-222222222101', '11111111-1111-4111-8111-111111111101', 'Staples & Rice', 'Royal Aged Basmati Rice', 'Extra-long aromatic aged grain ideal for biryani and everyday pulao.', 240, '1 kg', '/images/prod_basmati_rice_1797788367281.jpg', 'veg', true, true, 1),
  ('22222222-2222-4222-8222-222222222102', '11111111-1111-4111-8111-111111111101', 'Fresh Produce', 'Farm Fresh Produce Basket', 'Vine tomatoes, baby spinach bunch, golden potatoes & red onions picked today.', 160, '2 kg combo', '/images/prod_fresh_vegetables_1797788370397.jpg', 'veg', true, true, 2),
  ('22222222-2222-4222-8222-222222222103', '11111111-1111-4111-8111-111111111101', 'Staples & Rice', 'Unpolished Toor Dal', 'Protein-rich yellow split pigeon peas, stone-cleaned and naturally dried.', 165, '1 kg', null, 'veg', true, false, 3),
  ('22222222-2222-4222-8222-222222222104', '11111111-1111-4111-8111-111111111101', 'Staples & Rice', 'Chakki Fresh Whole Wheat Atta', 'MP Sharbati wheat milled daily for soft rotis that stay fresh longer.', 245, '5 kg', null, 'veg', true, false, 4),
  ('22222222-2222-4222-8222-222222222105', '11111111-1111-4111-8111-111111111101', 'Dairy & Bakery', 'Full Cream Fresh Milk', 'Pasteurized morning farm milk pouch, chilled and ready for tea or curd.', 68, '1 L', null, 'veg', true, true, 5),
  ('22222222-2222-4222-8222-222222222106', '11111111-1111-4111-8111-111111111101', 'Dairy & Bakery', 'Pure Cow Desi Ghee', 'Traditional bilona-style aromatic clarified butter in a sealed glass jar.', 320, '500 ml', null, 'veg', true, false, 6),
  ('22222222-2222-4222-8222-222222222107', '11111111-1111-4111-8111-111111111101', 'Oils & Spices', 'Cold-Pressed Mustard Oil', 'Kachi ghani pungent mustard oil for authentic North Indian tadka and pickles.', 210, '1 L', null, 'veg', true, false, 7),
  ('22222222-2222-4222-8222-222222222108', '11111111-1111-4111-8111-111111111101', 'Beverages & Tea', 'Assam Gold Leaf Tea', 'Single-origin CTC black tea blend with brisk malt notes for kadak chai.', 195, '500 g', null, 'veg', true, false, 8),
  -- Spice Hub Kitchen
  ('22222222-2222-4222-8222-222222222201', '11111111-1111-4111-8111-111111111102', 'Tandoor Starters', 'Smoky Paneer Tikka', 'Charcoal-grilled cottage cheese cubes with roasted peppers and mint chutney.', 280, '8 pcs', '/images/prod_paneer_tikka_1797788368403.jpg', 'veg', true, true, 1),
  ('22222222-2222-4222-8222-222222222202', '11111111-1111-4111-8111-111111111102', 'Signature Curries', 'Old Delhi Butter Chicken', 'Tandoor-charred chicken simmered in velvety tomato-cashew butter gravy.', 360, 'Serves 2', '/images/prod_butter_chicken_1797788369575.jpg', 'non_veg', true, true, 2),
  ('22222222-2222-4222-8222-222222222203', '11111111-1111-4111-8111-111111111102', 'Biryani & Rice', 'Awadhi Chicken Dum Biryani', 'Saffron basmati rice sealed in copper handi with spiced chicken and caramelized onions.', 340, 'Handi', '/images/hero_spice_hub_1797788368789.jpg', 'non_veg', true, true, 3),
  ('22222222-2222-4222-8222-222222222204', '11111111-1111-4111-8111-111111111102', 'Breads', 'Garlic Butter Naan', 'Clay-oven blistered flatbread brushed with roasted garlic and coriander butter.', 65, '1 pc', null, 'veg', true, false, 4),
  ('22222222-2222-4222-8222-222222222205', '11111111-1111-4111-8111-111111111102', 'Signature Curries', 'Slow-Simmered Dal Makhani', 'Black urad lentils cooked overnight over charcoal with cream and white butter.', 260, 'Serves 2', null, 'veg', true, false, 5),
  ('22222222-2222-4222-8222-222222222206', '11111111-1111-4111-8111-111111111102', 'Drinks & Desserts', 'Kesar Mango Lassi', 'Thick chilled yogurt smoothie blended with Alphonso mango pulp and saffron.', 110, '300 ml', null, 'veg', true, false, 6),
  ('22222222-2222-4222-8222-222222222207', '11111111-1111-4111-8111-111111111102', 'Drinks & Desserts', 'Warm Gulab Jamun', 'Milk-solid dumplings soaked in cardamom rose syrup, served warm.', 120, '2 pcs', null, 'veg', true, false, 7),
  -- Chai & Bun Corner
  ('22222222-2222-4222-8222-222222222301', '11111111-1111-4111-8111-111111111103', 'Hot Chai', 'Kulhad Masala Chai', 'Fresh ginger, crushed cardamom and strong Assam tea served in terracotta cup.', 35, '1 cup', null, 'veg', true, true, 1),
  ('22222222-2222-4222-8222-222222222302', '11111111-1111-4111-8111-111111111103', 'Snacks', 'Toasted Bun Maska', 'Soft bakery bun slathered with whipped salted butter.', 50, '1 pc', null, 'veg', true, false, 2)
on conflict (id) do nothing;

-- 5. WHATSAPP OFFER TEMPLATES
insert into public.offers (
  id, shop_id, template_type, title, discount_percent, promo_code, message_body, is_active
) values
  ('33333333-3333-4333-8333-333333333101', '11111111-1111-4111-8111-111111111101', 'festival', 'Festival Pantry Savings', 15, 'FEST15', 'Festive greetings from {SHOP_NAME}! Enjoy {DISCOUNT} off your monthly grocery basket with code {CODE}. Order directly on our app: {LINK}', true),
  ('33333333-3333-4333-8333-333333333102', '11111111-1111-4111-8111-111111111101', 'free_delivery', 'Free Delivery Alert', 0, 'FREEDEL', 'Skip the market queue! Get FREE doorstep delivery on orders above ₹500 from {SHOP_NAME}. Tap to order fresh staples now: {LINK}', true),
  ('33333333-3333-4333-8333-333333333201', '11111111-1111-4111-8111-111111111102', 'weekend_combo', 'Weekend Family Feast', 20, 'FEAST20', 'Weekend plans sorted! Order biryani, tandoor starters & naan combos at {DISCOUNT} off from {SHOP_NAME} using code {CODE}. Menu: {LINK}', true),
  ('33333333-3333-4333-8333-333333333202', '11111111-1111-4111-8111-111111111102', 'new_stock', 'Chef Special Launch', 10, 'NEW10', 'Fresh from our tandoor at {SHOP_NAME}: try our new Smoky Paneer Tikka & Dum Biryani with {DISCOUNT} off ({CODE}). Order now: {LINK}', true)
on conflict (id) do nothing;

-- 6. HOMEPAGE CAMPAIGNS
insert into public.campaigns (
  id, shop_id, shop_slug, shop_name, title, subtitle, label, cta_text, accent_color,
  image_url, billing_type, amount_charged, payment_status, duration_days, start_date, end_date, is_active, sort_order
) values
  (
    '44444444-4444-4444-8444-444444444101',
    '11111111-1111-4111-8111-111111111101',
    'sharma-kirana',
    'Sharma Kirana & Fresh',
    'Fresh Monthly Pantry Sale — Free Delivery Above ₹500',
    'Handpicked staples, basmati rice, farm-fresh produce & dairy delivered to your doorstep in 25 minutes. Earn loyalty points on every order.',
    'Featured Campaign',
    'Shop Sharma Kirana',
    '#0C831F',
    '/images/hero_sharma_kirana_1797788368272.jpg',
    'paid',
    1499,
    'paid',
    14,
    current_date - 2,
    current_date + 12,
    true,
    0
  ),
  (
    '44444444-4444-4444-8444-444444444102',
    '11111111-1111-4111-8111-111111111102',
    'spice-hub',
    'Spice Hub Kitchen',
    'Weekend Tandoor & Dum Biryani Feast',
    'Order straight from your table or get piping-hot curries & garlic naan delivered at 0% extra app fees. Use code FEAST20 at checkout.',
    'Yearly Plan Spotlight',
    'Explore Spice Hub Menu',
    '#C83E2B',
    '/images/hero_spice_hub_1797788368789.jpg',
    'subscription',
    0,
    'included',
    30,
    current_date - 5,
    current_date + 25,
    true,
    1
  )
on conflict (id) do nothing;

-- 7. SAMPLE ORDERS (Visible to Admin & respective Store Owners)
insert into public.orders (
  id, order_code, shop_id, customer_name, customer_phone, customer_address, table_number,
  fulfillment_type, payment_method, status, items, subtotal, delivery_fee,
  loyalty_points_redeemed, loyalty_discount, loyalty_points_earned, total_amount, created_at
) values
  ('55555555-5555-4555-8555-555555555101', 'SK-1001', '11111111-1111-4111-8111-111111111101', 'Ananya Verma', '9876543210', 'Flat 402, Green Valley Apartments, Sector 14', null, 'home_delivery', 'upi', 'new', '[{"productId":"22222222-2222-4222-8222-222222222101","name":"Royal Aged Basmati Rice","price":240,"quantity":2,"unit":"1 kg","dietary":"veg"},{"productId":"22222222-2222-4222-8222-222222222102","name":"Farm Fresh Produce Basket","price":160,"quantity":1,"unit":"2 kg combo","dietary":"veg"}]'::jsonb, 640, 0, 0, 0, 64, 640, now() - interval '2 hours'),
  ('55555555-5555-4555-8555-555555555102', 'SK-1002', '11111111-1111-4111-8111-111111111101', 'Rohan Malhotra', '9811122334', 'H.No. 18, Shanti Nagar Lane 3', null, 'home_delivery', 'cod', 'preparing', '[{"productId":"22222222-2222-4222-8222-222222222103","name":"Unpolished Toor Dal","price":165,"quantity":1,"unit":"1 kg","dietary":"veg"},{"productId":"22222222-2222-4222-8222-222222222105","name":"Full Cream Fresh Milk","price":68,"quantity":2,"unit":"1 L","dietary":"veg"}]'::jsonb, 301, 30, 30, 30, 27, 301, now() - interval '3 hours'),
  ('55555555-5555-4555-8555-555555555103', 'SK-1003', '11111111-1111-4111-8111-111111111101', 'Meera Joshi', '9822334455', 'Self-Pickup', null, 'self_pickup', 'upi', 'out_for_delivery', '[{"productId":"22222222-2222-4222-8222-222222222104","name":"Chakki Fresh Whole Wheat Atta","price":245,"quantity":2,"unit":"5 kg","dietary":"veg"},{"productId":"22222222-2222-4222-8222-222222222106","name":"Pure Cow Desi Ghee","price":320,"quantity":1,"unit":"500 ml","dietary":"veg"}]'::jsonb, 810, 0, 0, 0, 81, 810, now() - interval '1 day'),
  ('55555555-5555-4555-8555-555555555104', 'SK-1004', '11111111-1111-4111-8111-111111111101', 'Suresh Iyer', '9844556677', 'B-12, Parkview Residency', null, 'home_delivery', 'upi', 'delivered', '[{"productId":"22222222-2222-4222-8222-222222222101","name":"Royal Aged Basmati Rice","price":240,"quantity":2,"unit":"1 kg","dietary":"veg"},{"productId":"22222222-2222-4222-8222-222222222107","name":"Cold-Pressed Mustard Oil","price":210,"quantity":1,"unit":"1 L","dietary":"veg"}]'::jsonb, 690, 0, 0, 0, 69, 690, now() - interval '2 days'),
  ('55555555-5555-4555-8555-555555555105', 'SK-1005', '11111111-1111-4111-8111-111111111101', 'Vikram Singh', '9877889900', 'House 77, Model Town', null, 'home_delivery', 'upi', 'delivered', '[{"productId":"22222222-2222-4222-8222-222222222101","name":"Royal Aged Basmati Rice","price":240,"quantity":3,"unit":"1 kg","dietary":"veg"},{"productId":"22222222-2222-4222-8222-222222222106","name":"Pure Cow Desi Ghee","price":320,"quantity":1,"unit":"500 ml","dietary":"veg"}]'::jsonb, 1040, 0, 50, 50, 99, 990, now() - interval '4 days'),
  ('55555555-5555-4555-8555-555555555201', 'SH-1001', '11111111-1111-4111-8111-111111111102', 'Arjun Mehta', '9876543210', 'Dine-In', '4', 'dine_in', 'upi', 'new', '[{"productId":"22222222-2222-4222-8222-222222222201","name":"Smoky Paneer Tikka","price":280,"quantity":1,"unit":"8 pcs","dietary":"veg"},{"productId":"22222222-2222-4222-8222-222222222202","name":"Old Delhi Butter Chicken","price":360,"quantity":1,"unit":"Serves 2","dietary":"non_veg"},{"productId":"22222222-2222-4222-8222-222222222204","name":"Garlic Butter Naan","price":65,"quantity":3,"unit":"1 pc","dietary":"veg"}]'::jsonb, 835, 0, 0, 0, 83, 835, now() - interval '1 hour'),
  ('55555555-5555-4555-8555-555555555202', 'SH-1002', '11111111-1111-4111-8111-111111111102', 'Sneha Kulkarni', '9833221100', '19, Indiranagar 12th Main', null, 'home_delivery', 'upi', 'preparing', '[{"productId":"22222222-2222-4222-8222-222222222203","name":"Awadhi Chicken Dum Biryani","price":340,"quantity":2,"unit":"Handi","dietary":"non_veg"},{"productId":"22222222-2222-4222-8222-222222222206","name":"Kesar Mango Lassi","price":110,"quantity":2,"unit":"300 ml","dietary":"veg"}]'::jsonb, 900, 0, 40, 40, 86, 860, now() - interval '3 hours'),
  ('55555555-5555-4555-8555-555555555203', 'SH-1003', '11111111-1111-4111-8111-111111111102', 'Siddharth Rao', '9822119988', 'Dine-In', '2', 'dine_in', 'cod', 'delivered', '[{"productId":"22222222-2222-4222-8222-222222222201","name":"Smoky Paneer Tikka","price":280,"quantity":2,"unit":"8 pcs","dietary":"veg"},{"productId":"22222222-2222-4222-8222-222222222205","name":"Slow-Simmered Dal Makhani","price":260,"quantity":1,"unit":"Serves 2","dietary":"veg"},{"productId":"22222222-2222-4222-8222-222222222204","name":"Garlic Butter Naan","price":65,"quantity":4,"unit":"1 pc","dietary":"veg"}]'::jsonb, 1080, 0, 0, 0, 108, 1080, now() - interval '1 day'),
  ('55555555-5555-4555-8555-555555555204', 'SH-1004', '11111111-1111-4111-8111-111111111102', 'Karan Bedi', '9844112233', 'Dine-In', '6', 'dine_in', 'upi', 'delivered', '[{"productId":"22222222-2222-4222-8222-222222222203","name":"Awadhi Chicken Dum Biryani","price":340,"quantity":3,"unit":"Handi","dietary":"non_veg"},{"productId":"22222222-2222-4222-8222-222222222207","name":"Warm Gulab Jamun","price":120,"quantity":2,"unit":"2 pcs","dietary":"veg"}]'::jsonb, 1260, 0, 0, 0, 126, 1260, now() - interval '3 days')
on conflict (order_code) do nothing;

-- 8. LOYALTY ACCOUNTS
insert into public.loyalty_accounts (
  shop_id, customer_phone, customer_name, points_balance, lifetime_earned, lifetime_redeemed
) values
  ('11111111-1111-4111-8111-111111111101', '9876543210', 'Ananya Verma', 115, 115, 0),
  ('11111111-1111-4111-8111-111111111101', '9811122334', 'Rohan Malhotra', 47, 77, 30),
  ('11111111-1111-4111-8111-111111111102', '9876543210', 'Arjun Mehta', 83, 83, 0)
on conflict (shop_id, customer_phone) do nothing;

-- 9. OPTIONAL: Link Shop Owners after creating their accounts in Authentication -> Users
-- update public.shops set owner_id = (select id from auth.users where email = 'sharma@yourstore.com') where slug = 'sharma-kirana';
-- update public.shops set owner_id = (select id from auth.users where email = 'spicehub@yourstore.com') where slug = 'spice-hub';
