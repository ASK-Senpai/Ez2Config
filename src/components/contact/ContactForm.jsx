"use client";

import Input from "@/components/ui/Input";
import Textarea from "@/components/ui/Textarea";
import Button from "@/components/ui/Button";

export default function ContactForm() {
  function handleSubmit(event) {
    event.preventDefault();

    const formData = new FormData(event.currentTarget);

    const name = formData.get("name");
    const email = formData.get("email");
    const message = formData.get("message");

    const subject = encodeURIComponent(
      `EZConfig inquiry from ${name}`
    );

    const body = encodeURIComponent(
      `Name: ${name}\nEmail: ${email}\n\n${message}`
    );

    window.location.href =
      `mailto:asksenpai.dev@gmail.com?subject=${subject}&body=${body}`;
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-6"
    >
      <Input
        label="Name"
        name="name"
        type="text"
        placeholder="Your name"
        autoComplete="name"
        maxLength={100}
        required
      />

      <Input
        label="Email address"
        name="email"
        type="email"
        placeholder="name@example.com"
        autoComplete="email"
        required
      />

      <Textarea
        label="Message"
        name="message"
        placeholder="How can we help?"
        rows={6}
        maxLength={2000}
        required
      />

      <Button type="submit" className="w-full">
        Send message
      </Button>
    </form>
  );
}