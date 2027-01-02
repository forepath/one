/** What a promotion shows of a plan. */
export interface PromotionPlan {
  id: string;
  name: string;
  serviceType?: { name: string } | null;
}

/** Plans of the tenant. Answered by whoever owns the plans. */
export interface PromotionPlansApi {
  findById(id: string): Promise<PromotionPlan | null>;
  /** Answers 404 for an unknown one. */
  findByIdOrThrow(id: string): Promise<PromotionPlan>;
}

/** What a promotion shows of an article. */
export interface PromotionArticle {
  id: string;
  articleNumber: string;
  name: string;
}

/** Articles of the tenant. Answered by whoever owns the articles. */
export interface PromotionArticlesApi {
  /** Articles that are gone are missing. */
  findByIds(ids: string[]): Promise<PromotionArticle[]>;
}
