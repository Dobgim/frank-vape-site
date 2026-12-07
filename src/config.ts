/**
 * Site configuration.
 *
 * The original site posts newsletter signups and store requests to the
 * brand's own Firebase functions. This rebuild never sends visitor data
 * there. Leave an endpoint empty to keep submissions in this browser only
 * (localStorage, visible in DevTools), or point it at your own backend,
 * which receives the same JSON body the original sent.
 */
export const SIGNUP_ENDPOINT = "";
export const STORE_REQUEST_ENDPOINT = "";

/**
 * Supabase project that stores products, orders and uploaded media
 * (schema in supabase/schema.sql). The publishable key is meant to be public:
 * row-level security in the database decides what visitors and admins can do.
 */
export const SUPABASE_URL = "https://kchwjbqrqpzuqeedison.supabase.co";
export const SUPABASE_KEY = "sb_publishable_ZfKxvhWFsBhGo_Kp1l5fUg_mDkCbNR3";

/** After an order is saved, it is also POSTed here to be emailed (inbox set by the ORDER_EMAIL env var on Vercel; optional). */
export const ORDER_ENDPOINT = "/api/order";

/** Local snapshot of the public retailer feed (public/data/stores.json). */
export const STORE_FEED_URL = "/data/stores.json";

/** WhatsApp contact (international format, digits only). Shown as a chat button and in the footer. */
export const WHATSAPP_NUMBER = "19514908920";
export const WHATSAPP_DISPLAY = "+1 (951) 490-8920";
export const whatsappLink = (text = "Hi Gimme-Mwah! I have a question.") =>
  `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(text)}`;

export const UNDER_21_REDIRECT = "https://www.samhsa.gov/";
