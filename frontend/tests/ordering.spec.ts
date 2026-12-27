import {test,expect} from "@playwright/test";
import {randomBytes,randomUUID} from "node:crypto";

test("account, live cart, checkout and MCP console",async({page})=>{
  await page.goto("/");
  await page.getByRole("button",{name:"Create an account"}).click();
  await page.getByLabel("Email").fill(randomUUID()+"@example.com");
  await page.getByLabel("Password").fill(randomBytes(24).toString("base64url"));
  await page.getByRole("button",{name:"Create account",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Explore restaurants"})).toBeVisible();
  await page.locator(".restaurant").first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button",{name:"+ Add"}).filter({visible:true}).first().click();
  await page.getByRole("button",{name:"Close",exact:true}).click();
  await page.getByRole("button",{name:"Review order"}).click();
  await expect(page.getByRole("heading",{name:"Review order"})).toBeVisible();
  await page.getByRole("button",{name:"Confirm and place order"}).click();
  await expect(page.getByRole("heading",{name:"Orders"})).toBeVisible();
  await expect(page.getByText("PLACED",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Explore",exact:true}).click();
  await page.getByRole("button",{name:"Open MCP console"}).click();
  await expect(page.getByRole("dialog",{name:"MCP console"})).toBeVisible();
  await page.getByRole("combobox", {name:"Tool",exact:true}).selectOption("view_cart");
  await page.getByRole("button",{name:"Run tool"}).click();
  await expect(page.getByText('"total": 0', {exact:false})).toBeVisible();
});
