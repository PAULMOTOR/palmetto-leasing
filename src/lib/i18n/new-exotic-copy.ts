import type { Locale } from "./locale";
import { brandName, type NewExoticBrandSlug } from "@/lib/leasing/new-exotic";

export type NewExoticKey = keyof typeof EN;

const EN = {
  title: "Lease a new exotic | Palmetto",
  description:
    "Lease a new McLaren, Aston Martin, Rolls-Royce, Ferrari, Lamborghini, Bentley, Porsche or Mercedes-Benz G-Class in Canada. Flexible terms, any dealer, personal or business.",
  kicker: "New exotic leasing",
  hero: "Lease a new McLaren, Aston Martin, Rolls-Royce, Ferrari, Lamborghini, Bentley, Porsche or Mercedes-Benz G-Class in Canada.",
  heroBrand: "Lease a new {brand} in Canada.",
  lead: "Palmetto is the flexible way to lease a new exotic in Canada through any dealer.",
  pointTerms: "Flexible terms",
  pointOpenEnd: "Open-end options",
  pointDealer: "Any dealer",
  pointUse: "Personal or business leases",
  pointReview: "Fast credit review by our team",
  requestQuote: "Request a quote",
  call: "Call",
  brandsNav: "Choose a brand",
  seeInStock: "See the new {brand} in stock",
  fromMonthly: "From {price}/mo · {n} in stock now",
  trustLine: "Flexible terms · Open-end options · Any dealer · Personal or business · Fast credit review",
  otherMarques: "Other marques",
  formTitle: "Request a quote",
  formTitleSpecific: "Want a specific spec or allocation?",
  formLead: "Tell us what you are looking for. This is a quote request, not a credit application.",
  applyOnline: "Apply online in minutes once you are ready. This form only asks for a quote.",
  brand: "Brand",
  brandOther: "Other",
  selectBrand: "Select a brand",
  modelTrim: "Model / trim",
  allocation: "Build / allocation status",
  allocationHave: "I have an allocation",
  allocationOrdering: "Ordering",
  allocationLooking: "Still looking",
  dealer: "Dealer, if known",
  term: "Term",
  termMonths: "{n} months",
  kmPerYear: "Km per year",
  downPayment: "Down payment ($ or %)",
  leaseUse: "Personal or business",
  personal: "Personal",
  business: "Business",
  province: "Province",
  selectProvince: "Select your province",
  timeline: "Timeline",
  timelineNow: "Now",
  timeline13: "1–3 months",
  timeline36: "3–6 months",
  timelineLater: "Later",
  firstName: "First name",
  lastName: "Last name",
  email: "Email",
  phone: "Phone",
  lookingFor: "What are you looking for?",
  lookingForOptional: "Optional",
  consent:
    "I agree that Palmetto may contact me about this quote request and use the information I submit as described in the Privacy Policy.",
  privacy: "Privacy Policy",
  submit: "Send quote request",
  sending: "Sending…",
  success: "Thanks, our team will contact you shortly.",
  faqTitle: "Questions",
  faqAnyDealerQ: "How does a new-car lease work with any dealer?",
  faqAnyDealerA:
    "You choose the new exotic and the dealer. Palmetto structures the lease. You are not limited to one rooftop or a factory program. Flexible terms and open-end options can be reviewed for personal or business use.",
  faqOpenEndQ: "What is the difference between open-end and closed-end?",
  faqOpenEndA:
    "A closed-end lease sets a residual and kilometre allowance, then you return the car if you stay within those terms. An open-end lease can leave more room on residual, kilometres, and end-of-term choices. Our team can explain which structure fits the car and how you plan to use it.",
  faqBusinessQ: "Can I lease in a business name?",
  faqBusinessA:
    "Yes. Personal and business leases are both available. Tell us which you need on the quote request so the review matches the intended use.",
  faqEndQ: "What happens at lease end?",
  faqEndA:
    "At the end of the term you can return the car, buy it out, or roll into a new car, depending on the lease structure. We walk through those choices before you sign.",
  disclosure:
    "Quote requests are not credit applications. Final terms are subject to credit review. Taxes extra.",
} as const;

const FR: Record<NewExoticKey, string> = {
  title: "Crédit-bail d’une exotique neuve | Palmetto",
  description:
    "Prenez en crédit-bail une McLaren, une Aston Martin, une Rolls-Royce, une Ferrari, une Lamborghini, une Bentley, une Porsche ou une Mercedes-Benz G-Class neuve au Canada. Modalités souples, tout concessionnaire, personnel ou entreprise.",
  kicker: "Crédit-bail d’exotiques neuves",
  hero: "Prenez en crédit-bail une McLaren, une Aston Martin, une Rolls-Royce, une Ferrari, une Lamborghini, une Bentley, une Porsche ou une Mercedes-Benz G-Class neuve au Canada.",
  heroBrand: "Prenez en crédit-bail une {brand} neuve au Canada.",
  lead: "Palmetto est la façon souple de prendre en crédit-bail une exotique neuve au Canada, chez tout concessionnaire.",
  pointTerms: "Modalités souples",
  pointOpenEnd: "Options à durée ouverte",
  pointDealer: "Tout concessionnaire",
  pointUse: "Crédit-bail personnel ou d’entreprise",
  pointReview: "Étude de crédit rapide par notre équipe",
  requestQuote: "Demander une estimation",
  call: "Appelez",
  brandsNav: "Choisir une marque",
  seeInStock: "Voir les {brand} neuves en stock",
  fromMonthly: "À partir de {price}/mois · {n} en stock",
  trustLine:
    "Modalités souples · Options à durée ouverte · Tout concessionnaire · Personnel ou entreprise · Étude de crédit rapide",
  otherMarques: "Autres marques",
  formTitle: "Demander une estimation",
  formTitleSpecific: "Vous cherchez une version ou une allocation précise ?",
  formLead:
    "Dites-nous ce que vous recherchez. Il s’agit d’une demande d’estimation, pas d’une demande de crédit.",
  applyOnline:
    "Faites une demande en ligne en quelques minutes lorsque vous serez prêt. Ce formulaire sert uniquement à demander une estimation.",
  brand: "Marque",
  brandOther: "Autre",
  selectBrand: "Choisissez une marque",
  modelTrim: "Modèle / version",
  allocation: "Statut de fabrication / d’allocation",
  allocationHave: "J’ai une allocation",
  allocationOrdering: "En commande",
  allocationLooking: "En recherche",
  dealer: "Concessionnaire, si connu",
  term: "Durée",
  termMonths: "{n} mois",
  kmPerYear: "Km par année",
  downPayment: "Mise de fonds ($ ou %)",
  leaseUse: "Personnel ou entreprise",
  personal: "Personnel",
  business: "Entreprise",
  province: "Province",
  selectProvince: "Sélectionnez votre province",
  timeline: "Échéancier",
  timelineNow: "Maintenant",
  timeline13: "1 à 3 mois",
  timeline36: "3 à 6 mois",
  timelineLater: "Plus tard",
  firstName: "Prénom",
  lastName: "Nom",
  email: "Courriel",
  phone: "Téléphone",
  lookingFor: "Que recherchez-vous ?",
  lookingForOptional: "Facultatif",
  consent:
    "J’accepte que Palmetto communique avec moi au sujet de cette demande d’estimation et utilise les renseignements que je soumets, comme décrit dans la politique de confidentialité.",
  privacy: "Politique de confidentialité",
  submit: "Envoyer la demande d’estimation",
  sending: "Envoi…",
  success: "Merci, notre équipe communiquera avec vous sous peu.",
  faqTitle: "Questions",
  faqAnyDealerQ: "Comment fonctionne le crédit-bail d’une voiture neuve chez tout concessionnaire ?",
  faqAnyDealerA:
    "Vous choisissez l’exotique neuve et le concessionnaire. Palmetto structure le crédit-bail. Vous n’êtes pas limité à un seul établissement ni à un programme d’usine. Des modalités souples et des options à durée ouverte peuvent être étudiées pour un usage personnel ou d’entreprise.",
  faqOpenEndQ: "Quelle est la différence entre un crédit-bail à durée ouverte et à durée fermée ?",
  faqOpenEndA:
    "Un crédit-bail à durée fermée fixe une valeur résiduelle et une allocation de kilomètres, puis vous retournez la voiture si vous respectez ces modalités. Un crédit-bail à durée ouverte peut laisser plus de latitude sur la valeur résiduelle, les kilomètres et les choix en fin de terme. Notre équipe peut expliquer quelle structure convient à la voiture et à l’usage prévu.",
  faqBusinessQ: "Puis-je prendre un crédit-bail au nom d’une entreprise ?",
  faqBusinessA:
    "Oui. Le crédit-bail personnel et le crédit-bail d’entreprise sont tous deux offerts. Indiquez lequel vous voulez sur la demande d’estimation pour que l’étude corresponde à l’usage prévu.",
  faqEndQ: "Que se passe-t-il en fin de crédit-bail ?",
  faqEndA:
    "En fin de terme, vous pouvez retourner la voiture, la racheter ou passer à une voiture neuve, selon la structure du crédit-bail. Nous passons ces choix en revue avant la signature.",
  disclosure:
    "Les demandes d’estimation ne sont pas des demandes de crédit. Les modalités finales sont sous réserve d’une étude de crédit. Plus taxes applicables.",
};

export const NEW_EXOTIC_COPY: Record<Locale, Record<NewExoticKey, string>> = { en: EN, fr: FR };

export function newExoticText(
  locale: Locale,
  key: NewExoticKey,
  vars?: Record<string, string | number>,
): string {
  let text = NEW_EXOTIC_COPY[locale][key] ?? NEW_EXOTIC_COPY.en[key] ?? key;
  if (vars) {
    for (const [name, value] of Object.entries(vars)) {
      text = text.replaceAll(`{${name}}`, String(value));
    }
  }
  return text;
}

export function newExoticHero(locale: Locale, brand: NewExoticBrandSlug | ""): string {
  if (!brand) return newExoticText(locale, "hero");
  return newExoticText(locale, "heroBrand", { brand: brandName(brand) });
}
