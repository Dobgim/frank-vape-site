import { WHATSAPP_DISPLAY, whatsappLink } from "../config";

export function WhatsAppIcon({ size = 28 }: { size?: number }) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} fill="currentColor" aria-hidden="true">
      {/* speech bubble */}
      <path d="M16 3C8.8 3 3 8.6 3 15.6c0 2.5.8 4.9 2.1 6.9L3.4 29l6.8-1.7c1.8.9 3.8 1.4 5.8 1.4 7.2 0 13-5.6 13-12.6S23.2 3 16 3Zm0 23.4c-1.8 0-3.6-.5-5.1-1.3l-.4-.2-4 1 1-3.8-.3-.4a10.4 10.4 0 0 1-1.7-5.7C5.5 9.9 10.2 5.3 16 5.3s10.5 4.6 10.5 10.3S21.8 26.4 16 26.4Z" />
      {/* phone handset */}
      <path d="M21.9 18.9c-.3-.2-1.9-.9-2.2-1-.3-.1-.5-.2-.7.2-.2.3-.8 1-1 1.2-.2.2-.4.2-.7.1-.3-.2-1.4-.5-2.6-1.6-1-.9-1.6-1.9-1.8-2.2-.2-.3 0-.5.1-.7l.5-.6c.2-.2.2-.3.3-.6.1-.2 0-.4 0-.6l-1-2.4c-.3-.6-.5-.5-.7-.5h-.6c-.2 0-.6.1-.9.4-.3.3-1.2 1.1-1.2 2.8s1.2 3.2 1.4 3.5c.2.2 2.4 3.6 5.8 5 .8.4 1.4.6 1.9.7.8.3 1.5.2 2.1.1.6-.1 1.9-.8 2.2-1.5.3-.7.3-1.4.2-1.5-.1-.2-.3-.3-.6-.4Z" />
    </svg>
  );
}

/** Floating "Chat on WhatsApp" button, bottom-right on every public page. */
export default function WhatsAppButton() {
  return (
    <a
      href={whatsappLink()}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Chat with us on WhatsApp, ${WHATSAPP_DISPLAY} (opens in new tab)`}
      title="Chat with us on WhatsApp"
      className="fixed right-5 bottom-5 z-[1100] flex h-14 w-14 items-center justify-center rounded-full bg-[#25D366] text-white no-underline shadow-[0_8px_24px_rgba(0,0,0,0.18)] transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink max-md:right-4 max-md:bottom-4 max-md:h-[52px] max-md:w-[52px] print:hidden"
    >
      <WhatsAppIcon />
    </a>
  );
}
