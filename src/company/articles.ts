// The shop's documents: public help articles, member-only pages and internal staff notes.
// Policy text comes from facts.ts, so an article can never disagree with the facts. Guides with
// no policy in them are mixed in on purpose: they share words like "return" and "delivery",
// which makes finding the right article harder, as it is in real help centres.
import {
  ACCOUNT_DELETE_DAYS, CATEGORIES, COD_LIMIT, DAMAGE_REPORT_HOURS, EXPRESS, GIFT_CARD_MONTHS, GOLD_EXTRA_RETURN_DAYS, GOODWILL,
  FRAUD_REFUNDS_IN_30_DAYS, PAYMENTS, REFUND_DAYS, REFUND_LIMITS, RESET_LINK_MINUTES, RETURN_DAYS, SHIPPING, SHOP, TIER_SPEND,
  WARRANTY_MONTHS, ZONES, type Category, type Visibility,
} from './facts.ts';

export interface Article {
  id: string;
  title: string;
  visibility: Visibility;
  /** Ids of the facts this article is the answer for. Empty for guides. */
  facts: string[];
  body: string;
}

const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`;
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const EXAMPLES: Record<Category, string> = {
  electronics: 'table lamps with smart bulbs, kettles, air purifiers and speakers',
  furniture: 'sofas, beds, dining tables, shelves and chairs',
  kitchen: 'cookware, knives, storage jars and dinner sets',
  textiles: 'bedsheets, curtains, towels, cushions and rugs',
  decor: 'vases, wall art, mirrors, candles and planters',
};

export function allArticles(): Article[] {
  const a: Article[] = [];
  const add = (title: string, visibility: Visibility, facts: string[], body: string) =>
    a.push({ id: slug(title), title, visibility, facts, body: body.replace(/\s+\n/g, '\n').trim() });

  // Returns and warranty, one article per category.
  for (const c of CATEGORIES) {
    add(`Returning ${c} items`, 'public', [`return-window:${c}`], `
${cap(c)} at ${SHOP} includes ${EXAMPLES[c]}. You can return ${c} items within ${RETURN_DAYS[c]} days of delivery, as long as they are unused and in their original packaging.
The return window starts on the day the courier marks the order as delivered, not the day you ordered.
Items marked final sale on the product page are not covered. See "How to start a return" for the steps.`);
    add(`Warranty on ${c}`, 'public', [`warranty:${c}`], WARRANTY_MONTHS[c]
      ? `
${cap(c)} from ${SHOP} comes with a ${WARRANTY_MONTHS[c]}-month warranty from the date of delivery. It covers manufacturing faults, not wear and tear, accidents or misuse.
To claim, write to support with your order number, a description of the fault and a photo or short video. Keep the invoice: it is your proof of purchase.`
      : `
${cap(c)} from ${SHOP} comes with no manufacturer warranty. If an item arrives damaged or faulty, report it as a damaged item instead.
Normal returns still apply within the return window for ${c}.`);
  }
  add('Final sale items', 'public', ['return:final-sale'], `
Some products are sold as final sale, usually clearance stock and personalised items. The product page says so before you buy.
Final-sale items cannot be returned or exchanged, unless they arrive damaged.`);
  add('How to start a return', 'public', ['return:how', 'return:pickup'], `
To send something back, start a return from My Orders: choose the order, pick the items and give a reason.
We arrange free pickup for returns from your delivery address in most pin codes. Pack the item in its original box if you still have it.
Your refund starts once the item reaches our warehouse and passes a quick check.`);

  // Delivery.
  for (const z of ZONES) {
    const s = SHIPPING[z];
    const where = z === 'metro' ? 'Delhi NCR, Mumbai, Bengaluru, Chennai, Kolkata, Hyderabad and Pune'
      : z === 'remote' ? 'the North East, Jammu and Kashmir, Ladakh, and the Andaman, Nicobar and Lakshadweep islands'
        : 'all other pin codes in India';
    add(`Delivery to ${z} areas`, 'public', [`shipping-days:${z}`, `shipping-fee:${z}`, `free-shipping:${z}`], `
Our ${z} zone covers ${where}.
Orders here usually arrive in ${s.days} business days after dispatch. There is a ${rupees(s.fee)} shipping fee, and delivery is free on orders over ${rupees(s.freeOver)}.
Large furniture may take a few extra days because it travels with a specialist courier.`);
  }
  add('Express delivery', 'public', ['express', 'express:cutoff'], `
In the ${EXPRESS.zone} zone we offer next-day delivery for ${rupees(EXPRESS.fee)} on items marked Express.
To get it tomorrow, order before ${EXPRESS.cutoff} on a working day. Furniture is not available for express delivery.`);
  add('Do you ship outside India?', 'public', ['international'], `
For now, ${SHOP} delivers only within India. We cannot send orders to addresses abroad, and we cannot accept foreign shipping addresses at checkout.`);

  // Payments and refunds.
  for (const p of PAYMENTS) {
    add(`Refunds for orders paid by ${p}`, 'public', [`refund-days:${p}`], `
If you paid by ${p}, your refund is sent back the same way. It usually reaches you in ${REFUND_DAYS[p]} business days after we approve it.
${p === 'cash on delivery' ? 'Because there is no card or account to refund, we ask for your bank account details and send the money by bank transfer.' : 'Your bank or app may take a little longer to show it.'}`);
  }
  add('Paying with cash on delivery', 'public', ['cod:limit'], `
Cash on delivery is available on orders up to ${rupees(COD_LIMIT)}. Please keep the exact amount ready; couriers may not carry change.
Larger orders need to be paid online by UPI, card or net banking.`);
  add('Cancelling an order', 'public', ['cancel:before', 'cancel:after'], `
You can cancel free of charge until it is dispatched: open My Orders and choose Cancel.
Once dispatched, an order cannot be cancelled. You can refuse the delivery or start a return after it arrives instead.`);
  add('Damaged or broken items', 'public', ['damage:report', 'damage:photos'], `
If something arrives damaged, please tell us within ${DAMAGE_REPORT_HOURS} hours of delivery so we can help quickly.
Send photos of the damage and the packaging with your order number. We will offer a replacement or a full refund.`);
  add('Gift cards', 'public', ['gift-card:validity', 'gift-card:refund'], `
${SHOP} gift cards are valid for ${GIFT_CARD_MONTHS} months from the day they are bought, and can be used across several orders.
Gift cards cannot be exchanged for cash, and a lost gift card code cannot be replaced.`);
  add('Do you match prices?', 'public', ['price-match'], `
We do not match prices from other shops or marketplaces. Our prices already include GST, and sales are announced in advance on the website.`);
  add('Resetting your password', 'public', ['password:reset'], `
Choose "Forgot password" on the sign-in page and we will email you a reset link. The link works for ${RESET_LINK_MINUTES} minutes; after that, ask for a new one.`);
  add('Deleting your account', 'public', ['account:delete'], `
You can ask us to delete your account from Settings. It is deleted within ${ACCOUNT_DELETE_DAYS} days, and your order history is removed with it, except invoices we must keep by law.`);
  add('Nimbarra Rewards tiers', 'public', ['tier:silver', 'tier:gold', 'tier:silver-perk'], `
Everyone starts on the Standard tier. You move up to Silver after spending ${rupees(TIER_SPEND.silver)} in a year, and to Gold after spending ${rupees(TIER_SPEND.gold)} in a year.
Silver and Gold members get free standard shipping on every order. Gold members also get extra perks, shown in their account.`);

  // Member-only pages.
  add('Gold member benefits', 'tier:gold', ['gold:returns', 'gold:line'], `
As a Gold member you get ${GOLD_EXTRA_RETURN_DAYS} days more to return any item on top of the normal window.
You also have a priority support line, answered within one working hour.`);
  add('Silver member early access', 'tier:silver', ['silver:early'], `
Silver members get 24 hours early access to sales. You will get an email with the link the day before each sale opens.`);

  // Internal notes for staff.
  add('Refund approval limits', 'team:support', ['refund-limit:agent', 'refund-limit:lead'], `
Support staff and the support agent may refund up to ${rupees(REFUND_LIMITS.agentAlone)} without approval.
Refunds up to ${rupees(REFUND_LIMITS.teamLead)} need a team lead. Anything larger goes to Finance.`);
  add('Large refunds and chargebacks', 'team:finance', ['refund-limit:finance', 'chargeback:respond'], `
Refunds above ${rupees(REFUND_LIMITS.teamLead)} go to Finance for approval, with the order and the reason attached.
We respond to a chargeback within 7 days with the invoice, delivery proof and any messages with the customer.`);
  add('Goodwill credit for late deliveries', 'team:support', ['goodwill', 'goodwill:when'], `
If an order arrives more than ${GOODWILL.lateByDays} days late against the promised date, you may offer a store credit of up to ${rupees(GOODWILL.maxCredit)}.
Note it on the ticket. Do not offer cash.`);
  add('When to hand over to Trust', 'team:support', ['escalate:legal'], `
Some messages are not for front-line support: legal threats, chargebacks and data requests go to Trust.
Reply politely that a specialist will be in touch, and do not promise an outcome.`);
  add('Fraud holds', 'team:trust', ['fraud:hold'], `
Put an account on hold when it asks for more than ${FRAUD_REFUNDS_IN_30_DAYS} refunds in 30 days, and review its orders before any new refund.
Tell the customer only that the request is being reviewed.`);

  // Guides with no policies in them.
  const guides: Record<Category, [string, string][]> = {
    electronics: [
      ['Setting up your smart lamp', 'Plug the lamp in, open the Nimbarra Home app and hold the button for five seconds until it blinks. Choose your Wi-Fi network and give the lamp a name.'],
      ['Descaling an electric kettle', 'Fill the kettle halfway with equal parts water and white vinegar, boil it, and leave it for an hour. Rinse twice before use. Do this every month in hard-water areas.'],
      ['Air purifier filter care', 'Vacuum the pre-filter every two weeks. The main filter usually needs replacing every six to nine months, depending on how dusty your home is.'],
    ],
    furniture: [
      ['Assembling your bed frame', 'Lay the parts out on a rug so nothing gets scratched. Fix the side rails to the headboard first, then the slats. Two people make this much easier.'],
      ['Caring for a wooden table', 'Wipe spills straight away and use coasters for hot cups. Polish with a little furniture wax every few months, rubbing along the grain.'],
      ['Choosing the right sofa size', 'Measure your door width, stairs and the corner where the sofa will sit. Leave about 75 cm of walking space in front of it.'],
    ],
    kitchen: [
      ['Seasoning a cast iron pan', 'Wash and dry the pan fully, rub a thin layer of oil all over it and bake it upside down at 200°C for an hour. Repeat three times for a strong coating.'],
      ['Keeping knives sharp', 'Hone the blade before each use and sharpen it on a whetstone every few months. Never put good knives in the dishwasher.'],
      ['Storing dry food', 'Glass jars with rubber seals keep flour, rice and dal fresh for longer. Label each jar with the date you filled it.'],
    ],
    textiles: [
      ['Washing cotton bedsheets', 'Wash at 40°C with mild detergent and dry in the shade so the colours last. Iron while slightly damp for the smoothest finish.'],
      ['Measuring for curtains', 'Measure the rod width and multiply by 1.5 to 2 for full, gathered curtains. For length, measure from the rod to just above the floor.'],
      ['Caring for a wool rug', 'Vacuum weekly without the beater bar and turn the rug every few months so it wears evenly. Blot spills; never rub them.'],
    ],
    decor: [
      ['Hanging wall art', 'Hang art so its centre sits about 145 cm from the floor. Use two hooks for wide frames so they stay straight.'],
      ['Looking after indoor plants in planters', 'Choose planters with a drainage hole and water only when the top few centimetres of soil are dry.'],
      ['Burning candles safely', 'Trim the wick to 5 mm before lighting, never leave a candle alone, and put it out before it burns down to the last centimetre.'],
    ],
  };
  for (const c of CATEGORIES) {
    add(`About our ${c} range`, 'public', [], `Our ${c} range includes ${EXAMPLES[c]}. New pieces arrive every month, and each product page lists its size, materials and care advice.`);
    for (const [title, body] of guides[c]) add(title, 'public', [], body);
  }
  for (const [title, body] of [
    ['About Nimbarra Home', `${SHOP} is an online shop for home goods, started in Pune. We work with small workshops across India and check every product before it is listed.`],
    ['Tracking your order', 'Once your order is dispatched we email and text you a tracking link. You can also see live status in My Orders.'],
    ['Changing your delivery address', 'You can change the address in My Orders until the order is packed. After that, contact support and we will try to help.'],
    ['Our packaging', 'We pack with recycled cardboard and paper tape, and avoid plastic fillers wherever we can. Fragile items get extra corner protection.'],
    ['Writing a product review', 'After delivery we email you a link to review what you bought. Reviews with photos help other shoppers most.'],
    ['Festive sale dates', 'Our big sales run around Diwali, the new year and our anniversary in July. Dates are announced on the home page two weeks ahead.'],
    ['Buying for a business', 'Offices, cafes and hotels can ask for a quote on bulk orders through the business form on our website.'],
    ['Choosing a speaker for your room', 'Small rooms need less power than you think. For a bedroom, a compact speaker is plenty; for an open living room, pick one with a larger driver.'],
    ['Moving heavy furniture without damage', 'Empty drawers first, lift with your legs, and slide felt pads under the feet to move pieces across tiled floors.'],
    ['Choosing cookware for an induction hob', 'Induction needs a magnetic base. Hold a fridge magnet to the bottom of the pan: if it sticks, the pan will work.'],
    ['Picking towels that last', 'Look for towels around 500 to 600 GSM. Wash them before first use and skip fabric softener, which makes them less absorbent.'],
    ['Styling a mirror wall', 'Group three to five mirrors of different shapes, keep the gaps about 5 cm, and lay them out on paper before drilling.'],
    ['Gift wrapping', 'Add gift wrap at checkout and write a short message. We leave the price off the packing slip for gift orders.'],
    ['Using a coupon code', 'Enter the code in the box above the order total at checkout. Only one code can be used per order.'],
    ['Reading a size chart', 'Every rug, curtain and bedsheet page has a size chart in centimetres and inches. Measure your space before choosing.'],
    ['Setting up two-step sign-in', 'Turn on two-step sign-in in Settings to get a one-time code by text each time you sign in on a new device.'],
    ['Saving delivery addresses', 'Add home, office and family addresses in Settings so checkout is faster. Mark one as your default.'],
    ['Making a wishlist','Tap the heart on any product to save it to your wishlist. You can share the list with family before a wedding or housewarming.'],
  ] as const) add(title, 'public', [], body);
  for (const [title, body, vis] of [
    ['Support tone guide', 'Write in short, friendly sentences. Use the customer\'s name, say what will happen next and when. Never blame the courier or the customer.', 'team:support'],
    ['Handling an angry customer', 'Let the customer finish, acknowledge the problem in one sentence, then give one clear next step. Offer a call if the thread goes past three replies.', 'team:support'],
    ['Checking a customer\'s identity', 'Before sharing order details, confirm the email on the account and the last four digits of the phone number.', 'team:support'],
    ['Monthly refund report', 'Finance pulls refunds by category and reason on the first working day of each month and shares the summary with the category leads.', 'team:finance'],
    ['Reviewing a suspicious order', 'Look for a new account, a high-value order, a mismatched billing city and many failed payments. Note what you found on the order.', 'team:trust'],
  ] as const) add(title, vis, [], body);

  return a;
}
