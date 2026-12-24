import type { Locale } from "./locale";

export type HeritageKey = keyof typeof EN;

const EN = {
  robots: "noindex,nofollow",
  title: "Leasing since 1918 | Paul Motor Co.",
  description:
    "Paul Motor Co. has leased cars since 1918. Buy from your dealer, lease through Palmetto. Powered by Paul Motor Leasing.",
  kicker: "Paul Motor Co.",
  hero: "Leasing since 1918.",
  heroLead:
    "Family-owned, based in Montréal, and leasing across Canada and the United States.",
  positioning: "Built on reputation, ethics, service, technology and fast turnarounds.",
  dealerLine: "Buy from your dealer, lease through Palmetto",
  poweredBy: "Powered by Paul Motor Leasing",
  call: "Call",
  apply: "See cars and apply",
  storyTitle: "Oxford, Charleston, and a Ford franchise",
  storyBody:
    "In 1918, J. Robertson Paul, a Rhodes Scholar fresh from Oxford, returned home to Charleston, South Carolina, incorporated Paul Motor Company and secured its first Ford franchise. From the beginning, he offered in-house leasing to clients of exceptional credit. Paul Motor Co. has leased cars since the start, in 1918.",
  charterKicker: "Paul Motor Co. charter, February 19th, 1919",
  charterQuote: "To buy, sell, lease, store and repair automobiles and motor vehicles of all kinds",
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
  featured: "Featured cars",
  address:
    "Showroom: 4009 rue de Verdun · Atelier: 4045 rue de Verdun · Montréal, QC · (514) 767-0126",
  disclosure:
    "Estimates only, on approved credit. Rate shown 7.99% APR; taxes extra; excess km charges as listed. No fee to apply.",
} as const;

const FR: Record<HeritageKey, string> = {
  robots: "noindex,nofollow",
  title: "Crédit-bail depuis 1918 | Paul Motor Co.",
  description:
    "Paul Motor Co. offre le crédit-bail depuis 1918. Achetez chez votre concessionnaire, prenez en crédit-bail avec Palmetto. Propulsé par Paul Motor Leasing.",
  kicker: "Paul Motor Co.",
  hero: "Crédit-bail depuis 1918.",
  heroLead:
    "Entreprise familiale établie à Montréal, qui offre le crédit-bail partout au Canada et aux États-Unis.",
  positioning: "Bâti sur la réputation, l’éthique, le service, la technologie et des délais rapides.",
  dealerLine: "Achetez chez votre concessionnaire, prenez en crédit-bail avec Palmetto",
  poweredBy: "Propulsé par Paul Motor Leasing",
  call: "Appelez",
  apply: "Voir les voitures et faire une demande",
  storyTitle: "Oxford, Charleston et une concession Ford",
  storyBody:
    "En 1918, J. Robertson Paul, boursier Rhodes fraîchement revenu d’Oxford, rentre à Charleston, en Caroline du Sud, constitue Paul Motor Company et obtient sa première concession Ford. Dès le début, il offre le crédit-bail à l’interne aux clients dont le crédit est exceptionnel. Paul Motor Co. offre le crédit-bail depuis le commencement, en 1918.",
  charterKicker: "Charte de Paul Motor Co., 19 février 1919",
  charterQuote: "To buy, sell, lease, store and repair automobiles and motor vehicles of all kinds",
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
  featured: "Voitures en vedette",
  address:
    "Salle d’exposition : 4009, rue de Verdun · Atelier : 4045, rue de Verdun · Montréal, QC · (514) 767-0126",
  disclosure:
    "Estimations seulement, sous réserve d’approbation de crédit. Taux indiqué : 7,99 % TAC ; plus taxes applicables ; frais de km excédentaires selon l’estimation. Aucuns frais pour faire une demande.",
};

export const HERITAGE_COPY: Record<Locale, Record<HeritageKey, string>> = { en: EN, fr: FR };

export const HERITAGE_CHARTER_SRC = "/brand/pmc-charter-1919.jpg";
export const HERITAGE_CHARTER_SOURCE_URL =
  "https://paulmotorcompany.com/images/brand/pmc-charter-crop.jpg";

export function heritageText(locale: Locale, key: HeritageKey): string {
  return HERITAGE_COPY[locale][key];
}

export function heritageKeys(): HeritageKey[] {
  return Object.keys(EN) as HeritageKey[];
}
