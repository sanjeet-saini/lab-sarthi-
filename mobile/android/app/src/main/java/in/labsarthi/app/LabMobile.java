package in.labsarthi.app;
import android.content.Intent;
import android.net.Uri;
import android.webkit.CookieManager;
import androidx.core.content.FileProvider;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.*;
import java.net.*;
import java.util.UUID;
import javax.net.ssl.HttpsURLConnection;

@CapacitorPlugin(name="LabMobile")
public class LabMobile extends Plugin {
    private static boolean trusted(Uri u) {
        return "https".equals(u.getScheme()) && "app.labsarthi.in".equals(u.getHost())
            && (u.getPort()==-1 || u.getPort()==443) && u.getUserInfo()==null;
    }
    private void openOutside(Uri u) {
        String scheme=u.getScheme();
        if (!("https".equals(scheme)||"http".equals(scheme)||"tel".equals(scheme)||"mailto".equals(scheme)||"whatsapp".equals(scheme)||"geo".equals(scheme))) throw new IllegalArgumentException("Unsupported link");
        getActivity().startActivity(new Intent(Intent.ACTION_VIEW,u).addCategory(Intent.CATEGORY_BROWSABLE));
    }
    @Override public Boolean shouldOverrideLoad(Uri u) {
        if (u.toString().equals(getBridge().getErrorUrl())) return false;
        if(trusted(u) && !(u.getPath()!=null && u.getPath().matches("(?i).*(/pdf|\\.pdf)$"))) return null;
        try { openOutside(u); } catch(RuntimeException ignored) {}
        return true;
    }
    @PluginMethod public void external(PluginCall call) {
        try { openOutside(Uri.parse(call.getString("url",""))); call.resolve(); }
        catch(RuntimeException e){call.reject("No app can open this link.");}
    }
    private File directory(){return new File(getContext().getCacheDir(),"shared-reports");}
    @Override public void load() {
        File[] files=directory().listFiles();
        if(files!=null) for(File f:files) if(f.lastModified()<System.currentTimeMillis()-3600000L) f.delete();
    }
    @PluginMethod public void shareReport(PluginCall call) {
        Uri u=Uri.parse(call.getString("url",""));
        if(!trusted(u)||u.getQuery()!=null||u.getFragment()!=null||u.getPath()==null||!u.getPath().matches("/r/[A-Za-z0-9_-]{22}/pdf")){
            call.reject("Choose an approved report.");return;
        }
        String cookie=CookieManager.getInstance().getCookie(u.toString());
        getBridge().execute(()->{
            HttpsURLConnection connection=null;File file=null;
            try{
                connection=(HttpsURLConnection)new URL(u.toString()).openConnection();
                connection.setInstanceFollowRedirects(false);connection.setUseCaches(false);
                connection.setConnectTimeout(15000);connection.setReadTimeout(30000);
                if(cookie!=null)connection.setRequestProperty("Cookie",cookie);
                if(connection.getResponseCode()!=200||!"application/pdf".equalsIgnoreCase(connection.getHeaderField("Content-Type").split(";")[0]))throw new IOException();
                File dir=directory();if(!dir.isDirectory()&&!dir.mkdirs())throw new IOException();
                file=new File(dir,"report-"+UUID.randomUUID()+".pdf");
                try(BufferedInputStream in=new BufferedInputStream(connection.getInputStream());OutputStream out=new FileOutputStream(file)){
                    byte[] magic=new byte[5];new DataInputStream(in).readFully(magic);
                    if(!java.util.Arrays.equals(magic,new byte[]{37,80,68,70,45}))throw new IOException();
                    out.write(magic);byte[] buf=new byte[16384];int n,total=5;
                    while((n=in.read(buf))!=-1){total+=n;if(total>64*1024*1024)throw new IOException();out.write(buf,0,n);}
                }
                Uri content=FileProvider.getUriForFile(getContext(),getContext().getPackageName()+".fileprovider",file);
                Intent send=new Intent(Intent.ACTION_SEND).setType("application/pdf").putExtra(Intent.EXTRA_STREAM,content).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                send.setClipData(android.content.ClipData.newRawUri("Lab report",content));
                File shared=file;getActivity().runOnUiThread(()->{try{getActivity().startActivity(Intent.createChooser(send,"Share report PDF"));call.resolve();}
                catch(RuntimeException e){shared.delete();call.reject("Sharing is unavailable.");}});
            }catch(Exception e){if(file!=null)file.delete();call.reject("Unable to download the approved report.");}
            finally{if(connection!=null)connection.disconnect();}
        });
    }
}
