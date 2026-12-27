import {test,expect} from "@playwright/test";
import {randomBytes,randomUUID} from "node:crypto";

test("account, restaurant locations, live cart and checkout",async({page})=>{
  await page.goto("/");
  await page.getByRole("button",{name:"Create an account"}).click();
  await page.getByLabel("Email").fill(randomUUID()+"@example.com");
  await page.getByLabel("Password").fill(randomBytes(24).toString("base64url"));
  await page.getByRole("button",{name:"Create account",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Explore restaurants"})).toBeVisible();
  await expect(page.getByRole("heading",{name:"Find a place on the map"})).toBeVisible();
  await expect(page.getByRole("button",{name:/exact coordinates/}).first()).toBeVisible();
  await expect(page.getByRole("button",{name:"Open MCP console"})).toHaveCount(0);
  await expect(page.getByText("Project dataset files",{exact:false})).toHaveCount(0);
  await page.locator(".restaurant").first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button",{name:"+ Add"}).filter({visible:true}).first().click();
  await page.getByRole("button",{name:"Close",exact:true}).click();
  await page.getByRole("button",{name:"Review order"}).click();
  await expect(page.getByRole("heading",{name:"Review order"})).toBeVisible();
  await page.getByRole("button",{name:"Confirm and place order"}).click();
  await expect(page.getByRole("heading",{name:"Orders"})).toBeVisible();
  await expect(page.getByText("PLACED",{exact:true})).toBeVisible();
  await expect(page.getByText(/km travelled/)).toBeVisible();
});
