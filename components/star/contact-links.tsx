import { Mail, Phone } from "lucide-react";
import { siteConfig } from "@/config/site";

const messengers = [
  {
    key: "whatsapp",
    label: "WhatsApp",
    glyph: <>
      <path fillRule="evenodd" d="M12 1.5a10.3 10.3 0 1 1-4.9 19.4L1.3 22.5 3 16.9A10.3 10.3 0 0 1 12 1.5Zm0 1.9a8.4 8.4 0 0 0-7.3 12.6l.3.5-.9 3.2 3.3-.9.4.3A8.4 8.4 0 1 0 12 3.4Z"/>
      <path d="M8 6.9c.6-.3 1.2-.2 1.4.2l1.1 2.5c.2.5-.5 1.1-1 1.7.7 1.5 2 2.6 3.6 3.3.5-.5 1-1.6 1.6-1.4l2.4 1.1c.6.3.3 1.4-.2 2-1.1 1.3-2.8 1.2-5.3-.1-2.4-1.3-4.6-3.8-5-5.8C6.3 9 7 7.5 8 6.9Z"/>
    </>,
  },
  {
    key: "telegram",
    label: "Telegram",
    glyph: <path fillRule="evenodd" d="M12 1a11 11 0 1 1 0 22 11 11 0 1 1 0-22ZM5.2 11.6l12.2-5c.8-.3 1.3.1 1.1 1l-1.9 10.2c-.1.8-.7 1.1-1.4.6l-4.4-3.2c-.6-.4-.4-.8 0-1.2l5-4.7c.3-.4.1-.6-.3-.3l-6.7 4.2c-.4.2-.8.3-1.3.1l-2.4-.8c-.7-.2-.6-.6.1-.9Z"/>,
  },
  {
    key: "max",
    label: "MAX",
    glyph: <path fillRule="evenodd" d="M12 1C5.7 1 1 5.9 1 12c0 3.7.6 7.8 1.8 10.3.4.8 1.4.9 2 .3L7 21a11 11 0 1 0 5-20Zm0 5.3a5.7 5.7 0 1 1-2.4 10.9l-1.8 1.2C6.9 16.5 6.3 14 6.3 12A5.7 5.7 0 0 1 12 6.3Z"/>,
  },
] as const;

export function ContactLinks() {
  const { phone, email } = siteConfig;
  return (
    <address className="direct-contacts">
      <a href={"tel:" + phone.replace(/[^+0-9]/g, "")}>
        <Phone size={18} strokeWidth={1.7} aria-hidden="true"/>{phone}
      </a>
      <a href={"mailto:" + email}>
        <Mail size={18} strokeWidth={1.7} aria-hidden="true"/>{email}
      </a>
      <div className="messenger-links">
        {messengers.map(({ key, label, glyph }) => {
          const href = siteConfig.messengers[key].trim();
          const icon = <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true">{glyph}</svg>;
          if (!href.startsWith("https://")) {
            const status = label + " — ссылка пока недоступна";
            return <span key={key} role="img" aria-label={status} title={status}>{icon}</span>;
          }
          return <a key={key} className={key} href={href} aria-label={label} title={label}
            target="_blank" rel="noopener noreferrer">{icon}</a>;
        })}
      </div>
    </address>
  );
}
