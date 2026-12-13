export interface BikeSummaryDTO {
  id: string;
  slug: string;
  name: string;
  brand: string;
  category: {
    name: string;
    slug: string;
  };
  pricePerDay: number;
  city: string;
  imageUrl: string;
  ratingAvg: number;
  ratingCount: number;
  instantBooking: boolean;
}

export interface BikeDetailDTO extends BikeSummaryDTO {
  gallery: string[];
  description: string | null;
  securityDeposit: number;
  engineCc: number | null;
  mileageKmpl: number | null;
  fuelTankLitres: number | null;
  hasAbs: boolean;
  seatHeightMm: number | null;
  luggageCapacityL: number | null;
  helmetIncluded: boolean;
  deliveryAvailable: boolean;
  destination: { name: string; slug: string } | null;
}

export interface BikeSearchResultDTO {
  bikes: BikeSummaryDTO[];
  total: number;
  page: number;
  pageSize: number;
}

/** One city riders can filter bikes by, with how many bikes are listed there. */
export interface BikeCityDTO {
  city: string;
  count: number;
}

export interface BikeSearchParams {
  location?: string;
  /** Exact city match (case-insensitive) — the app's city picker. `location` stays a free-text search. */
  city?: string;
  category?: string;
  priceMin?: number;
  priceMax?: number;
  brand?: string;
  instantBooking?: boolean;
  sort?: "price_asc" | "price_desc" | "rating";
  page?: number;
  pageSize?: number;
}
