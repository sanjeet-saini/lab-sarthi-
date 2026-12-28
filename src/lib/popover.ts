/** Convert viewport measurements into fixed-position CSS coordinates, including
 * CSS zoom used by embedded/zoomed workspaces. Native browser zoom uses scale=1.
 */
export function popoverPosition(bounds: { left: number; top: number; bottom: number; width: number }, viewport: {width:number;height:number}, scale=1, preferredWidth=420, preferredHeight=360) {
  const width=Math.min(preferredWidth*scale,Math.max(bounds.width,240*scale),viewport.width-24);
  const below=viewport.height-bounds.bottom-17, above=bounds.top-17;
  const height=Math.max(44,Math.min(preferredHeight*scale,Math.max(below,above)));
  const top=below>=Math.min(preferredHeight*scale,above)?bounds.bottom+5:Math.max(12,bounds.top-height-5);
  return {width:width/scale,left:Math.max(12,Math.min(bounds.left,viewport.width-width-12))/scale,top:top/scale,maxHeight:height/scale};
}
