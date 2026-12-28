import {expect,it} from "vitest";
import {mergeMatrixRows} from "../helpers/matrix-report";
const previous=[{browser:"chromium",id:1},{browser:"webkit",id:2}];
it("retains both completed engines when Firefox crashes before producing a row",()=>{
  expect(mergeMatrixRows(previous,[],["firefox"],1)).toEqual(previous);
});
it("adds a complete Firefox measurement without inventing or removing earlier coverage",()=>{
  expect(mergeMatrixRows(previous,[{browser:"firefox",id:3}],["firefox"],1)).toEqual([...previous,{browser:"firefox",id:3}]);
});
it("keeps a prior completed engine if its retry fails part way",()=>{
  const completed=[{browser:"firefox",id:1},{browser:"firefox",id:2}];
  expect(mergeMatrixRows(completed,[{browser:"firefox",id:3}],["firefox"],2)).toEqual(completed);
});
it("requires an incomplete retained engine to be selected again",()=>{
  expect(()=>mergeMatrixRows(previous,[],["firefox"],2)).toThrow("prior coverage is incomplete");
});
