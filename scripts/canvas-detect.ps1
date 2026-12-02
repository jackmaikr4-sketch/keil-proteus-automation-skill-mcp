param([Parameter(Mandatory=$true)][string]$Png)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -ReferencedAssemblies System.Drawing @'
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
public static class CanvasDetect {
 static int[] Pixels(Bitmap b,out int w,out int h){
  w=b.Width;h=b.Height;var d=b.LockBits(new Rectangle(0,0,w,h),ImageLockMode.ReadOnly,PixelFormat.Format32bppArgb);
  try{var p=new int[w*h];for(int y=0;y<h;y++)Marshal.Copy(IntPtr.Add(d.Scan0,y*d.Stride),p,y*w,w);return p;}finally{b.UnlockBits(d);}
 }
 // Longest run of the exact colour along each column/row, so dashed or partial objects do not count as a border.
 public static string Sheet(string path,int rgb){
  using(var b=new Bitmap(path)){
   int w,h;var p=Pixels(b,out w,out h);
   var colRun=new int[w];var rowRun=new int[h];
   for(int x=0;x<w;x++){int run=0;for(int y=0;y<h;y++){if((p[y*w+x]&0xFFFFFF)==rgb){run++;if(run>colRun[x])colRun[x]=run;}else run=0;}}
   for(int y=0;y<h;y++){int run=0;for(int x=0;x<w;x++){if((p[y*w+x]&0xFFFFFF)==rgb){run++;if(run>rowRun[y])rowRun[y]=run;}else run=0;}}
   int maxC=0,maxR=0;foreach(var v in colRun)maxC=Math.Max(maxC,v);foreach(var v in rowRun)maxR=Math.Max(maxR,v);
   int left=-1,right=-1,top=-1,bottom=-1;
   for(int x=0;x<w;x++)if(colRun[x]>=maxC*0.9){if(left<0)left=x;right=x;}
   for(int y=0;y<h;y++)if(rowRun[y]>=maxR*0.9){if(top<0)top=y;bottom=y;}
   return string.Format("{{\"width\":{0},\"height\":{1},\"left\":{2},\"top\":{3},\"right\":{4},\"bottom\":{5},\"maxColRun\":{6},\"maxRowRun\":{7}}}",w,h,left,top,right,bottom,maxC,maxR);
  }
 }
}
'@
[CanvasDetect]::Sheet($Png,0x0000C0)
