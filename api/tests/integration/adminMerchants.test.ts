import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { LocalDiskStorage } from "../../src/core/storage/localDiskStorage.js";
import { CampaignModel } from "../../src/modules/campaign/campaign.model.js";
import { MerchantModel } from "../../src/modules/merchant/merchant.model.js";
import { backfillMerchants } from "../../src/scripts/lib/backfillMerchants.js";
import { adminCookie, createAdmin, fakePng } from "../helpers/admin.js";
import { createCampaign, daysFrom, NOW } from "../helpers/factories.js";
import { testApp } from "../helpers/testApp.js";

const uploadDir = mkdtempSync(path.join(tmpdir(), "offer-finder-merchants-"));
const storage = new LocalDiskStorage(uploadDir, "http://api.test/uploads");
const app = () => testApp({ storage });
const fileFor = (url: string) => path.join(uploadDir, url.replace("http://api.test/uploads/", ""));

let cookie = "";
beforeEach(async () => {
  await createAdmin();
  cookie = await adminCookie();
});
afterAll(() => rmSync(uploadDir, { recursive: true, force: true }));

const body = (overrides: Record<string, unknown> = {}) => ({
  name: "Winter Deals",
  merchantName: "Bata",
  merchantCategory: "Fashion",
  offerTitle: "Flat 20% off",
  reward: { title: "Gift card" },
  schedule: { startAt: daysFrom(NOW, 1).toISOString(), endAt: daysFrom(NOW, 10).toISOString() },
  ...overrides,
});

const create = (overrides: Record<string, unknown> = {}) =>
  app().post("/v1/admin/campaigns").set("Cookie", cookie).send(body(overrides)).expect(201);
interface CampaignBody {
  merchantCategory: string;
  media: { logoUrl: string | null };
}
const getCampaign = async (id: string): Promise<CampaignBody> => {
  const res = await app().get(`/v1/admin/campaigns/${id}`).set("Cookie", cookie).expect(200);
  return res.body.data as CampaignBody;
};
const uploadLogo = (id: string, png = fakePng(100, 100)) =>
  app()
    .post(`/v1/admin/campaigns/${id}/media/logo`)
    .set("Cookie", cookie)
    .attach("file", png, { filename: "logo.png", contentType: "image/png" })
    .expect(200);

describe("saved merchants", () => {
  it("saves the merchant of a new campaign and lists it with its category", async () => {
    const { body: res } = await create();
    expect(res.data).toMatchObject({ merchantName: "Bata", merchantCategory: "Fashion" });
    expect(res.data.merchantId).toEqual(expect.any(String));

    const list = await app().get("/v1/admin/merchants").set("Cookie", cookie).expect(200);
    expect(list.body.data).toEqual([
      { id: res.data.merchantId, name: "Bata", category: "Fashion", logoUrl: null },
    ]);
    const categories = await app()
      .get("/v1/admin/merchants/categories")
      .set("Cookie", cookie)
      .expect(200);
    expect(categories.body.data).toEqual(["Fashion"]);
  });

  it("saves categories for reuse and keeps the first spelling", async () => {
    const first = await create();
    await create({ merchantName: "Apex", merchantCategory: "fashion " });
    const apex = await create({ merchantName: "Foodi", merchantCategory: "Food" });
    expect(apex.body.data.merchantCategory).toBe("Food");
    const categories = await app()
      .get("/v1/admin/merchants/categories")
      .set("Cookie", cookie)
      .expect(200);
    expect(categories.body.data).toEqual(["Fashion", "Food"]);
    expect((await getCampaign(first.body.data.id as string)).merchantCategory).toBe("Fashion");
  });

  it("reuses a merchant whatever the spacing or case of its name", async () => {
    const first = await create();
    const second = await create({ merchantName: "  bata ", merchantCategory: undefined });
    expect(second.body.data).toMatchObject({
      merchantId: first.body.data.merchantId,
      merchantName: "Bata",
      merchantCategory: "Fashion",
    });
    expect(await MerchantModel.countDocuments()).toBe(1);
  });

  it("updates every campaign of a merchant when its category changes", async () => {
    const first = await create();
    await create({ merchantCategory: "Shoes" });
    expect((await getCampaign(first.body.data.id as string)).merchantCategory).toBe("Shoes");
  });

  it("stores the logo on the merchant, shows it on all its campaigns and replaces the old file", async () => {
    const first = await create();
    const second = await create();
    const firstUpload = await uploadLogo(first.body.data.id as string);
    const firstLogo = firstUpload.body.data.media.logoUrl as string;
    expect(firstLogo).toMatch(/^http:\/\/api\.test\/uploads\/merchants\/\w+\/logo-\w{12}\.png$/);
    expect((await getCampaign(second.body.data.id as string)).media.logoUrl).toBe(firstLogo);

    const replaced = await uploadLogo(second.body.data.id as string, fakePng(120, 120));
    const newLogo = replaced.body.data.media.logoUrl as string;
    expect((await getCampaign(first.body.data.id as string)).media.logoUrl).toBe(newLogo);
    expect(existsSync(fileFor(firstLogo))).toBe(false);
    expect(existsSync(fileFor(newLogo))).toBe(true);
  });

  it("gives a campaign the saved logo when it picks an existing merchant", async () => {
    const first = await create();
    const logo = (await uploadLogo(first.body.data.id as string)).body.data.media.logoUrl;
    const later = await create({ name: "Spring Deals" });
    expect(later.body.data.media.logoUrl).toBe(logo);
  });

  it("keeps the merchant's logo when one of its draft campaigns is deleted", async () => {
    const first = await create();
    await create();
    const logo = (await uploadLogo(first.body.data.id as string)).body.data.media.logoUrl;
    await app()
      .delete(`/v1/admin/campaigns/${first.body.data.id as string}`)
      .set("Cookie", cookie)
      .expect(204);
    expect(existsSync(fileFor(logo as string))).toBe(true);
  });

  it("moves a campaign to another merchant with that merchant's logo", async () => {
    const bata = await create();
    await uploadLogo(bata.body.data.id as string);
    const other = await create({ merchantName: "Apex", merchantCategory: "Shoes" });
    const moved = await app()
      .patch(`/v1/admin/campaigns/${other.body.data.id as string}`)
      .set("Cookie", cookie)
      .send({ merchantName: "Bata" })
      .expect(200);
    expect(moved.body.data).toMatchObject({
      merchantId: bata.body.data.merchantId,
      merchantCategory: "Fashion",
    });
    expect(moved.body.data.media.logoUrl).toBe(
      (await getCampaign(bata.body.data.id as string)).media.logoUrl,
    );
  });
});

describe("merchant backfill", () => {
  it("creates one merchant per name for older campaigns and links them, sharing a logo", async () => {
    const older = await createCampaign();
    const withLogo = await createCampaign();
    await CampaignModel.updateOne(
      { _id: withLogo._id },
      { $set: { merchantName: "merchant ", "media.logoUrl": "https://cdn.example.com/logo.png" } },
    );

    expect(await backfillMerchants()).toEqual({ merchants: 1, campaigns: 2 });
    const merchant = await MerchantModel.findOne().lean().orFail();
    expect(merchant.logoUrl).toBe("https://cdn.example.com/logo.png");
    const linked = await CampaignModel.find({ _id: { $in: [older._id, withLogo._id] } }).lean();
    for (const c of linked) {
      expect(c.merchantId?.toString()).toBe(merchant._id.toString());
      expect(c.media.logoUrl).toBe("https://cdn.example.com/logo.png");
    }

    expect(await backfillMerchants()).toEqual({ merchants: 0, campaigns: 0 });
  });
});
