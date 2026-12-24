import type { Locale } from "./locale";

export type HeritageKey = keyof typeof EN;

const EN = {
  robots: "noindex,nofollow",
  title: "Paul Motor Co. | Palmetto",
  description:
    "Paul Motor Co., established 1918. Buy from your dealer, lease through Palmetto. Powered by Paul Motor Leasing.",
  kicker: "Paul Motor Co., est. 1918",
  hero: "More than 100 years of automotive history, with a single focus on leasing through Palmetto.",
  dealerLine: "Buy from your dealer, lease through Palmetto",
  poweredBy: "Powered by Paul Motor Leasing",
  call: "Call",
  apply: "See cars and apply",
  storyTitle: "A family name in automobiles",
  storyBody:
    "Paul Motor Co. was established in 1918. The Paul family’s roots go from Kirkcudbright, Scotland to Charleston, South Carolina in the 1870s.",
  focusTitle: "A single focus on leasing",
  focusBody:
    "Palmetto is the lease-finance layer. You choose the car with the selling dealer, then lease through Palmetto. [VERIFY: leasing since 1918?]",
  trustTitle: "Clear terms, careful handling",
  trustBody:
    "Quotes on this page are estimates, plus applicable tax. Final terms are only those in the signed lease. The leasing entity is Paul Motor Leasing at 4009 Rue Verdun, Montreal, QC H4G 1L1.",
  secureTitle: "Secure application",
  secureBody:
    "This site uses an encrypted connection. A credit check is requested only when you apply and consent. [VERIFY: four generations?]",
  expertiseTitle: "Deep expertise",
  expertiseBody:
    "The same live inventory, quote panel, and application used on Palmetto are available here. [VERIFY: deep expertise wording]",
  featured: "Featured collector cars",
  address: "Paul Motor Leasing · 4009 Rue Verdun, Montreal, QC H4G 1L1 · (514) 767-0126",
  disclosure:
    "Estimates only, on approved credit. Rate shown 7.99% APR; taxes extra; excess km charges as listed. No fee to apply.",
} as const;

const FR: Record<HeritageKey, string> = {
  robots: "noindex,nofollow",
  title: "Paul Motor Co. | Palmetto",
  description:
    "Paul Motor Co., fondée en 1918. Achetez chez votre concessionnaire, prenez en crédit-bail avec Palmetto. Propulsé par Paul Motor Leasing.",
  kicker: "Paul Motor Co., fondée en 1918",
  hero: "Plus de 100 ans d’histoire automobile, avec un seul objet : le crédit-bail par l’entremise de Palmetto.",
  dealerLine: "Achetez chez votre concessionnaire, prenez en crédit-bail avec Palmetto",
  poweredBy: "Propulsé par Paul Motor Leasing",
  call: "Appelez",
  apply: "Voir les voitures et faire une demande",
  storyTitle: "Un nom de famille dans l’automobile",
  storyBody:
    "Paul Motor Co. a été fondée en 1918. Les racines de la famille Paul vont de Kirkcudbright, en Écosse, à Charleston, en Caroline du Sud, dans les années 1870.",
  focusTitle: "Un seul objet : le crédit-bail",
  focusBody:
    "Palmetto est la couche de financement par crédit-bail. Vous choisissez la voiture chez le concessionnaire vendeur, puis vous prenez en crédit-bail avec Palmetto. [VERIFY : crédit-bail depuis 1918 ?]",
  trustTitle: "Des conditions claires, un traitement soigné",
  trustBody:
    "Les estimations de cette page sont indicatives, plus taxes applicables. Les conditions finales sont uniquement celles du contrat signé. L’entité de crédit-bail est Paul Motor Leasing, au 4009 Rue Verdun, Montréal, QC H4G 1L1.",
  secureTitle: "Demande sécurisée",
  secureBody:
    "Ce site utilise une connexion chiffrée. Une vérification de crédit n’est demandée que lorsque vous faites une demande et que vous consentez. [VERIFY : quatre générations ?]",
  expertiseTitle: "Une expertise approfondie",
  expertiseBody:
    "Le même inventaire en direct, le même panneau d’estimation et la même demande que sur Palmetto sont offerts ici. [VERIFY : formulation de l’expertise]",
  featured: "Voitures de collection en vedette",
  address: "Paul Motor Leasing · 4009 Rue Verdun, Montréal, QC H4G 1L1 · (514) 767-0126",
  disclosure:
    "Estimations seulement, sous réserve d’approbation de crédit. Taux indiqué : 7,99 % TAC ; plus taxes applicables ; frais de km excédentaires selon l’estimation. Aucuns frais pour faire une demande.",
};

export const HERITAGE_COPY: Record<Locale, Record<HeritageKey, string>> = { en: EN, fr: FR };

export function heritageText(locale: Locale, key: HeritageKey): string {
  return HERITAGE_COPY[locale][key];
}

export function heritageKeys(): HeritageKey[] {
  return Object.keys(EN) as HeritageKey[];
}
