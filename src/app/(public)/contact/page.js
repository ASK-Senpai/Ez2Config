import Container from "@/components/ui/Container";
import ContactForm from "@/components/contact/ContactForm";

export const metadata = {
  title: "Contact | EZConfig",
  description: "Get in touch with the EZConfig team.",
};

export default function ContactPage() {
  return (
    <Container className="py-16 md:py-24">

      <div className="
        grid md:grid-cols-2
        gap-12 md:gap-20
        max-w-5xl mx-auto
        items-start
      ">

        {/* Contact information */}
        <div>
          <h1 className="
            text-4xl md:text-5xl
            font-medium tracking-tight
          ">
            Get in touch.
          </h1>

          <p className="
            mt-5 max-w-md
            text-secondary leading-relaxed
          ">
            Have a question, found a bug or want to
            suggest a feature? We would like to hear from you.
          </p>

          <div className="mt-10 border-t border-border">

            <div className="py-6 border-b border-border">
              <h2 className="text-sm font-medium">
                General inquiries
              </h2>

              <a
                href="mailto:asksenpai.dev@gmail.com"
                className="
                  inline-block mt-2 text-sm
                  text-secondary hover:text-accent
                  transition-colors
                  break-all
                "
              >
                asksenpai.dev@gmail.com
              </a>

              <p className="text-xs text-muted text-center mt-1">
                Opens your default email application.
              </p>
            </div>

            <div className="py-6 border-b border-border">
              <h2 className="text-sm font-medium">
                Social
              </h2>

              <a
                href="https://www.instagram.com/asksenpai.dev/"
                target="_blank"
                rel="noopener noreferrer"
                className="
                  inline-flex items-center gap-2 mt-2
                  text-sm text-secondary
                  hover:text-accent transition-colors
                "
              >
                @asksenpai.dev

                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M7 17L17 7M7 7h10v10" />
                </svg>
              </a>
            </div>

          </div>
        </div>

        {/* Contact form */}
        <div>
          <ContactForm />
        </div>

      </div>

    </Container>
  );
}