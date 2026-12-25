import type { Locale } from "./locale";

export type HeritageKey = keyof typeof EN;

const EN = {
  robots: "noindex,nofollow",
  title: "Since 1918 | Paul Motor Co.",
  description:
    "Paul Motor Co. started leasing in 1918. Buy from your dealer, lease through Palmetto. Powered by Paul Motor Leasing.",
  kicker: "Paul Motor Co.",
  hero: "Since 1918.",
  heroLead:
    "Paul Motor Co. started leasing in 1918. Five generations of the Paul family. Buy from your dealer, lease through Palmetto.",
  positioning: "Built on reputation, ethics, service, technology and fast turnarounds.",
  dealerLine: "Buy from your dealer, lease through Palmetto",
  poweredBy: "Powered by Paul Motor Leasing",
  call: "Call",
  apply: "See cars and apply",
  chipFamily: "Family-owned since 1918",
  chipGolden: "Golden Rule service",
  chipSecure: "Secure online, Canada-wide",
  storyToggle: "Our story",
  storyTitle: "Oxford, Charleston, and a Ford franchise",
  storyBody:
    "In 1918, J. Robertson Paul, a Rhodes Scholar fresh from Oxford, returned home to Charleston, South Carolina, incorporated Paul Motor Company and secured its first Ford franchise. From the beginning, he offered in-house leasing to clients of exceptional credit. Paul Motor Co. started leasing in 1918.",
  charterKicker: "Paul Motor Co. charter, February 19th, 1919",
  charterPlaque: "Paul Motor Co. charter · February 19th, 1919",
  charterQuote: "To buy, sell, lease, store and repair automobiles and motor vehicles of all kinds",
  charterQuoteDisplay: "“To buy, sell, lease, store and repair automobiles and motor vehicles of all kinds.”",
  charterTranslationNote: "",
  charterNote:
    "The company was incorporated in February 1919. The charter is dated February 19th, 1919.",
  charterAlt: "The 1919 Paul Motor Company charter",
  charterSource: "Charter image from paulmotorcompany.com.",
  generationsTitle: "Five generations",
  generationsBody:
    "Five generations of Paul men have worked for Paul Motor Co. The company remains family-owned.",
  palmettoNote:
    "The palmetto logo honours South Carolina’s state tree, where the company’s roots began.",
  valuesTitle: "The Golden Rule",
  valuesBody:
    "Integrity rooted in the Golden Rule: treat people the way you would want to be treated. Strategic leasing advice, without sales pressure, and a dedicated advisor at every stage.",
  secureTitle: "Secure, online, Canada-wide",
  secureBody:
    "Every step happens online, on secure, encrypted systems, with a dedicated advisor at every stage. Documents can be signed remotely. Palmetto leases across Canada. A credit check is requested only when you apply and consent.",
  familyAlt: "Five generations of the Paul family",
  familyCaption: "Five generations of the Paul family",
  featured: "Featured cars",
  address:
    "Showroom: 4009 rue de Verdun · Atelier: 4045 rue de Verdun · Montréal, QC · (514) 767-0126",
  disclosure:
    "Estimates only, on approved credit. Rate shown 7.99% APR; taxes extra; excess km charges as listed. No fee to apply.",
} as const;

const FR: Record<HeritageKey, string> = {
  robots: "noindex,nofollow",
  title: "Depuis 1918 | Paul Motor Co.",
  description:
    "Paul Motor Co. a commencé à offrir le crédit-bail en 1918. Achetez chez votre concessionnaire, prenez en crédit-bail avec Palmetto. Propulsé par Paul Motor Leasing.",
  kicker: "Paul Motor Co.",
  hero: "Depuis 1918.",
  heroLead:
    "Paul Motor Co. a commencé à offrir le crédit-bail en 1918. Cinq générations de la famille Paul. Achetez chez votre concessionnaire, prenez en crédit-bail avec Palmetto.",
  positioning: "Bâti sur la réputation, l’éthique, le service, la technologie et des délais rapides.",
  dealerLine: "Achetez chez votre concessionnaire, prenez en crédit-bail avec Palmetto",
  poweredBy: "Propulsé par Paul Motor Leasing",
  call: "Appelez",
  apply: "Voir les voitures et faire une demande",
  chipFamily: "Entreprise familiale depuis 1918",
  chipGolden: "Service selon la règle d’or",
  chipSecure: "Sécurisé, en ligne, partout au Canada",
  storyToggle: "Notre histoire",
  storyTitle: "Oxford, Charleston et une concession Ford",
  storyBody:
    "En 1918, J. Robertson Paul, boursier Rhodes fraîchement revenu d’Oxford, rentre à Charleston, en Caroline du Sud, constitue Paul Motor Company et obtient sa première concession Ford. Dès le début, il offre le crédit-bail à l’interne aux clients dont le crédit est exceptionnel. Paul Motor Co. a commencé à offrir le crédit-bail en 1918.",
  charterKicker: "Charte de Paul Motor Co., 19 février 1919",
  charterPlaque: "Charte de Paul Motor Co. · 19 février 1919",
  charterQuote: "To buy, sell, lease, store and repair automobiles and motor vehicles of all kinds",
  charterQuoteDisplay:
    "« Acheter, vendre, offrir en crédit-bail, entreposer et réparer des automobiles et des véhicules à moteur de toutes sortes.\u00a0»",
  charterTranslationNote: "(traduction)",
  charterNote:
    "L’entreprise a été constituée en février 1919. La charte est datée du 19 février 1919. Objet inscrit : acheter, vendre, offrir en crédit-bail, entreposer et réparer des automobiles et des véhicules à moteur de toutes sortes.",
  charterAlt: "La charte de 1919 de Paul Motor Company",
  charterSource: "Image de la charte tirée de paulmotorcompany.com.",
  generationsTitle: "Cinq générations",
  generationsBody:
    "Cinq générations d’hommes de la famille Paul ont travaillé pour Paul Motor Co. L’entreprise demeure familiale.",
  palmettoNote:
    "Le logo au palmier rend hommage à l’arbre emblématique de la Caroline du Sud, là où les racines de l’entreprise ont commencé.",
  valuesTitle: "La règle d’or",
  valuesBody:
    "Une intégrité ancrée dans la règle d’or : traiter les gens comme on voudrait être traité. Des conseils stratégiques en crédit-bail, sans pression de vente, et un conseiller dédié à chaque étape.",
  secureTitle: "Sécurisé, en ligne, partout au Canada",
  secureBody:
    "Chaque étape se fait en ligne, sur des systèmes sécurisés et chiffrés, avec un conseiller dédié à chaque étape. Les documents peuvent être signés à distance. Palmetto offre le crédit-bail partout au Canada. Une vérification de crédit n’est demandée que lorsque vous faites une demande et que vous consentez.",
  familyAlt: "Cinq générations de la famille Paul",
  familyCaption: "Cinq générations de la famille Paul",
  featured: "Voitures en vedette",
  address:
    "Salle d’exposition : 4009, rue de Verdun · Atelier : 4045, rue de Verdun · Montréal, QC · (514) 767-0126",
  disclosure:
    "Estimations seulement, sous réserve d’approbation de crédit. Taux indiqué : 7,99 % TAC ; plus taxes applicables ; frais de km excédentaires selon l’estimation. Aucuns frais pour faire une demande.",
};

export const HERITAGE_COPY: Record<Locale, Record<HeritageKey, string>> = { en: EN, fr: FR };

export const HERITAGE_CHARTER_SRC = "/brand/pmc-charter-1919.jpg";
export const HERITAGE_FAMILY_SRC = "/brand/pmc-family.jpg";
export const HERITAGE_CHARTER_SOURCE_URL =
  "https://paulmotorcompany.com/images/brand/pmc-charter-crop.jpg";

export function heritageText(locale: Locale, key: HeritageKey): string {
  return HERITAGE_COPY[locale][key];
}

export function heritageKeys(): HeritageKey[] {
  return Object.keys(EN) as HeritageKey[];
}
