import {expect,it} from "vitest";
import {popoverPosition} from "../../src/lib/popover";
it.each([1,1.25,1.5])("keeps a bottom-edge picker inside a 320px screen at %s zoom",scale=>{
  const position=popoverPosition({left:200,top:500,bottom:544,width:100},{width:320,height:568},scale);
  expect(position.left*scale).toBeGreaterThanOrEqual(12);
  expect((position.left+position.width)*scale).toBeLessThanOrEqual(308);
  expect(position.top*scale).toBeGreaterThanOrEqual(12);
  expect((position.top+position.maxHeight)*scale).toBeLessThanOrEqual(556);
});
