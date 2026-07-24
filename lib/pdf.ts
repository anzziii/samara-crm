export function formatPdfMoney(value: number) {
  return `INR ${new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: 0,
  }).format(Number(value))}`;
}

export function formatPdfAccommodation(unitCodes: string[]) {
  const oneBedroomCount = unitCodes.filter((code) => code.startsWith("1BH")).length;
  const twoBedroomCount = unitCodes.filter((code) => code.startsWith("2BH")).length;
  const roomCount = oneBedroomCount + twoBedroomCount * 2;

  if (oneBedroomCount === 3 && twoBedroomCount === 2) {
    return "Full property (7 rooms)";
  }

  const parts = [
    twoBedroomCount ? `2BHK x ${twoBedroomCount}` : "",
    oneBedroomCount ? `1BHK x ${oneBedroomCount}` : "",
  ].filter(Boolean);
  const roomLabel = `${roomCount} room${roomCount === 1 ? "" : "s"}`;
  return `${parts.join(" + ")} (${roomLabel})`;
}

export function confirmationPdfFilename(reference: string, guestName: string) {
  const safePart = (value: string, fallback: string) => {
    const sanitized = value
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .replace(/-+/g, "-");
    return sanitized || fallback;
  };

  return `${safePart(reference, "Samara-booking")}-${safePart(guestName, "Guest")}.pdf`;
}
