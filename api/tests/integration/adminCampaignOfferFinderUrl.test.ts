import { beforeEach, describe, expect, it } from "vitest";
import { CampaignModel } from "../../src/modules/campaign/campaign.model.js";
import { adminCookie, createAdmin } from "../helpers/admin.js";
import { createCampaign, daysFrom, NOW } from "../helpers/factories.js";
import { testApp } from "../helpers/testApp.js";

let cookie = "";
beforeEach(async () => {
  await createAdmin();
  cookie = await adminCookie();
});

const body = (overrides: Record<string, unknown> = {}) => ({
  name: "Winter Deals",
  merchantName: "Bata",
  offerTitle: "Flat 20% off",
  reward: { title: "Gift card" },
  schedule: { startAt: daysFrom(NOW, -1).toISOString(), endAt: daysFrom(NOW, 10).toISOString() },
  ...overrides,
});
const create = (overrides: Record<string, unknown> = {}) =>
  testApp().post("/v1/admin/campaigns").set("Cookie", cookie).send(body(overrides));
const patch = (id: string, send: Record<string, unknown>) =>
  testApp().patch(`/v1/admin/campaigns/${id}`).set("Cookie", cookie).send(send);

describe("campaign offer finder link", () => {
  it("defaults to no link", async () => {
    const res = await create().expect(201);
    expect(res.body.data.offerFinderUrl).toBe("");
  });

  it("stores a link on create and changes or clears it on edit", async () => {
    const res = await create({ offerFinderUrl: " https://offer-finder.com/offers/bata " }).expect(
      201,
    );
    const id = res.body.data.id as string;
    expect(res.body.data.offerFinderUrl).toBe("https://offer-finder.com/offers/bata");

    const changed = await patch(id, { offerFinderUrl: "https://offer-finder.com/x" }).expect(200);
    expect(changed.body.data.offerFinderUrl).toBe("https://offer-finder.com/x");

    const cleared = await patch(id, { offerFinderUrl: "" }).expect(200);
    expect(cleared.body.data.offerFinderUrl).toBe("");
  });

  it.each(["offer-finder.com/bata", "javascript:alert(1)", "ftp://offer-finder.com"])(
    "rejects %s",
    async (offerFinderUrl) => {
      await create({ offerFinderUrl }).expect(400);
    },
  );

  it("gives the offer site the link, or null when there is none", async () => {
    const without = await createCampaign({ sortOrder: 1 });
    const withLink = await createCampaign({ sortOrder: 2 });
    await CampaignModel.updateOne(
      { _id: withLink._id },
      { $set: { offerFinderUrl: "https://offer-finder.com/bata" } },
    );
    const res = await testApp().get("/v1/campaigns").expect(200);
    const byId = new Map(
      (res.body.data as { id: string; offerFinderUrl: string | null }[]).map((o) => [o.id, o]),
    );
    expect(byId.get(withLink._id.toString())?.offerFinderUrl).toBe(
      "https://offer-finder.com/bata",
    );
    expect(byId.get(without._id.toString())?.offerFinderUrl).toBeNull();
  });
});
