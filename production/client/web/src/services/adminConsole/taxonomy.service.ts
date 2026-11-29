import { http } from "@/services/api/http";

const BASE = "/api/v1/access-control/org/taxonomy";

export type TaxonomyCatalog = {
  _id: string;
  id: string;
  title: string;
  description: string;
  catalogKey: string;
  internalId: string;
};

export type TaxonomyTermPair = { key: string; value: unknown; type?: string };

export type TaxonomyTerm = {
  _id: string;
  id: string;
  label: string;
  description: string;
  key?: string;
  pairs: TaxonomyTermPair[];
};

export async function listCatalogs(): Promise<TaxonomyCatalog[]> {
  return http.get<TaxonomyCatalog[]>(`${BASE}/catalogs`);
}

export async function createCatalog(input: {
  title: string;
  description?: string;
  catalogKey?: string;
}): Promise<TaxonomyCatalog> {
  return http.post<TaxonomyCatalog>(`${BASE}/catalogs`, input);
}

export async function updateCatalog(
  catalogId: string,
  input: { title?: string; description?: string; catalogKey?: string },
): Promise<TaxonomyCatalog> {
  return http.put<TaxonomyCatalog>(`${BASE}/catalogs/${catalogId}`, input);
}

export async function deleteCatalog(catalogId: string): Promise<void> {
  await http.delete(`${BASE}/catalogs/${catalogId}`);
}

export async function listTerms(catalogId: string): Promise<TaxonomyTerm[]> {
  return http.get<TaxonomyTerm[]>(`${BASE}/catalogs/${catalogId}/terms`);
}

export async function createTerm(
  catalogId: string,
  input: { label: string; description?: string; key?: string; pairs?: TaxonomyTermPair[] },
): Promise<TaxonomyTerm> {
  return http.post<TaxonomyTerm>(`${BASE}/catalogs/${catalogId}/terms`, input);
}

export async function updateTerm(
  catalogId: string,
  termId: string,
  input: { label?: string; description?: string; key?: string; pairs?: TaxonomyTermPair[] },
): Promise<TaxonomyTerm> {
  return http.put<TaxonomyTerm>(`${BASE}/catalogs/${catalogId}/terms/${termId}`, input);
}

export async function deleteTerm(catalogId: string, termId: string): Promise<void> {
  await http.delete(`${BASE}/catalogs/${catalogId}/terms/${termId}`);
}
