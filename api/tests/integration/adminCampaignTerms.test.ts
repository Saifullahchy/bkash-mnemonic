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
  schedule: { startAt: daysFrom(NOW, 1).toISOString(), endAt: daysFrom(NOW, 10).toISOString() },
  ...overrides,
});
const create = (overrides: Record<string, unknown> = {}) =>
  testApp().post("/v1/admin/campaigns").set("Cookie", cookie).send(body(overrides)).expect(201);

describe("prize headline and campaign terms", () => {
  it("stores a custom headline and sanitised terms", async () => {
    const res = await create({
      reward: { title: "Gift card", headline: "Top sharer takes home" },
      termsHtml:
        '<p>Valid in Dhaka.</p><script>alert(1)</script><p onclick="x()">One per person</p>',
    });
    expect(res.body.data.reward.headline).toBe("Top sharer takes home");
    expect(res.body.data.termsHtml).toBe("<p>Valid in Dhaka.</p><p>One per person</p>");
  });

  it("treats an empty editor as no campaign terms", async () => {
    const res = await create({ termsHtml: "<p></p>" });
    expect(res.body.data.termsHtml).toBe("");
  });

  it("updates terms and headline on edit", async () => {
    const { body: created } = await create();
    const res = await testApp()
      .patch(`/v1/admin/campaigns/${created.data.id as string}`)
      .set("Cookie", cookie)
      .send({ termsHtml: "<p>New rules</p>", reward: { headline: "Win a" } })
      .expect(200);
    expect(res.body.data).toMatchObject({
      termsHtml: "<p>New rules</p>",
      reward: { headline: "Win a", title: "Gift card" },
    });
  });

  it("gives the offer site the headline (default when empty) and the campaign's terms", async () => {
    const plain = await createCampaign({ sortOrder: 1 });
    const custom = await createCampaign({ sortOrder: 2 });
    await CampaignModel.updateOne(
      { _id: custom._id },
      { $set: { "reward.headline": "Top sharer gets", termsHtml: "<p>Own terms</p>" } },
    );
    const res = await testApp().get("/v1/campaigns").expect(200);
    const byId = new Map(
      (
        res.body.data as { id: string; reward: { headline: string }; termsHtml: string | null }[]
      ).map((o) => [o.id, o]),
    );
    expect(byId.get(plain._id.toString())).toMatchObject({
      reward: { headline: "You could win an" },
      termsHtml: null,
    });
    expect(byId.get(custom._id.toString())).toMatchObject({
      reward: { headline: "Top sharer gets" },
      termsHtml: "<p>Own terms</p>",
    });
  });
});
