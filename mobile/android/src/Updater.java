package chat.onemail.mobile;

import android.app.*;
import android.content.*;
import android.content.pm.*;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.widget.Toast;
import org.json.*;
import java.io.*;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.*;
import javax.net.ssl.HttpsURLConnection;

final class Updater {
    static final String COS="onemail-files-1259342303.cos.ap-shanghai.myqcloud.com";
    static final String FEED="https://"+COS+"/files/android/";
    static final int CAP=100*1024*1024;
    private final MainActivity app;
    private final SharedPreferences cache;
    private final File apk;
    private JSONObject offer;

    Updater(MainActivity app){
        this.app=app;
        cache=app.getSharedPreferences("android-updates",Context.MODE_PRIVATE);
        apk=new File(app.getCacheDir(),"onemail-update.apk");
    }
    private void fetch(String name,OutputStream out,int max,boolean report)throws Exception{
        URL url=new URL(FEED+name);
        for(int i=0;i<5;i++){
            String host=url.getHost();
            if(!"https".equals(url.getProtocol())||url.getUserInfo()!=null||url.getPort()!=-1||
               !host.equals(COS))throw new Exception("无效的更新来源");
            HttpsURLConnection c=(HttpsURLConnection)url.openConnection();
            c.setConnectTimeout(10000);c.setReadTimeout(18000);
            c.setInstanceFollowRedirects(false);c.setUseCaches(false);
            c.setRequestProperty("Accept-Encoding","identity");
            c.setRequestProperty("Cache-Control","no-cache");
            try{
                int status=c.getResponseCode();
                if(status>=300&&status<400&&c.getHeaderField("Location")!=null){url=new URL(url,c.getHeaderField("Location"));continue;}
                if(status==404)throw new Exception(report?"未找到安装包，请重新检查更新":"暂未找到 Android 更新清单");
                if(status!=200)throw new Exception("更新服务暂不可用 · HTTP "+status);
                try(InputStream in=c.getInputStream()){
                    byte[] buf=new byte[32768];
                    int delivered=0,last=-1;
                    for(int n;(n=in.read(buf))!=-1;){
                        delivered+=n;
                        if(delivered>max)throw new Exception("更新文件超过预期大小");
                        out.write(buf,0,n);
                        if(report&&100.0*delivered/max>=last+2){
                            last=(int)(100.0*delivered/max);app.progress(last);
                        }
                    }
                }
                return;
            }finally{c.disconnect();}
        }
        throw new Exception("更新地址跳转异常");
    }
    static void validate(JSONObject json)throws Exception {
        if(!"chat.onemail.android".equals(json.optString("package"))||json.optInt("code")<1||json.optLong("code")>Integer.MAX_VALUE||
           !json.optString("version").matches("[0-9]+\\.[0-9]+\\.[0-9]+")||
           !json.optString("asset").equals("onemail-android-"+json.optString("version")+".apk")||
           json.optLong("size")<=0||json.optLong("size")>CAP||!json.optString("sha256").matches("[0-9a-f]{64}"))
            throw new Exception("更新清单无效");
    }
    private PackageInfo current()throws Exception{
        return app.getPackageManager().getPackageInfo(app.getPackageName(),PackageManager.GET_SIGNATURES);
    }
    private static long code(PackageInfo info){
        return Build.VERSION.SDK_INT>=28?info.getLongVersionCode():info.versionCode;
    }
    private JSONObject check(boolean auto)throws Exception{
        long now=System.currentTimeMillis(),checked=cache.getLong("checked",0);
        String raw=cache.getString("manifest","");
        if(!auto||raw.isEmpty()||now<checked||now-checked>=86400000L){
            if(auto&&raw.isEmpty()&&now>=checked&&now-checked<3600000L)return null;
            ByteArrayOutputStream out=new ByteArrayOutputStream();
            if(raw.isEmpty())cache.edit().putLong("checked",now).apply();
            fetch("android-update.json",out,65536,false);
            raw=new String(out.toByteArray(),StandardCharsets.UTF_8);
            validate(new JSONObject(raw));
            checked=now;
            cache.edit().putString("manifest",raw).putLong("checked",now).apply();
        }
        JSONObject manifest=new JSONObject(raw);
        validate(manifest);
        boolean available=manifest.getLong("code")>code(current());
        offer=available?manifest:null;
        if(!available)apk.delete();
        return new JSONObject().put("checked",checked).put("available",available)
            .put("version",manifest.getString("version")).put("code",manifest.getInt("code"))
            .put("notes",manifest.optString("notes")).put("size",manifest.getLong("size"))
            .put("ready",available&&apk.exists()&&cache.getString("download","").equals(manifest.getString("sha256")));
    }
    private void verify(File file)throws Exception{
        if(file.length()!=offer.getLong("size"))throw new Exception("下载不完整，请重新下载");
        MessageDigest digest=MessageDigest.getInstance("SHA-256");
        try(InputStream in=new FileInputStream(file)){
            byte[] buf=new byte[32768];
            for(int n;(n=in.read(buf))!=-1;)digest.update(buf,0,n);
        }
        StringBuilder hex=new StringBuilder();
        for(byte b:digest.digest())hex.append(String.format(Locale.ROOT,"%02x",b&255));
        if(!hex.toString().equals(offer.getString("sha256")))throw new Exception("安装包完整性校验失败");
        PackageInfo installed=current();
        PackageInfo next=app.getPackageManager().getPackageArchiveInfo(file.getAbsolutePath(),PackageManager.GET_SIGNATURES);
        if(next==null||!installed.packageName.equals(next.packageName)||code(next)<=code(installed)||
           code(next)!=offer.getLong("code")||!offer.getString("version").equals(next.versionName))
            throw new Exception("包名或版本不匹配，已停止安装");
        if(installed.signatures==null||installed.signatures.length==0||!Arrays.equals(installed.signatures,next.signatures))
            throw new Exception("与当前安装签名不同，已停止安装");
    }

    Object handle(String op,JSONObject data)throws Exception {
        if("updateCheck".equals(op))return check(data.optBoolean("auto"));
        if(offer==null||data.optInt("code")!=offer.getInt("code"))throw new Exception("请重新检查更新");
        if("updateDownload".equals(op)){
            File part=File.createTempFile("upgrade-",".apk",app.getCacheDir());
            try{
                try(OutputStream out=new FileOutputStream(part)){fetch(offer.getString("asset"),out,offer.getInt("size"),true);}
                verify(part);
                if(!part.renameTo(apk))throw new IOException("无法写入安装包");
                cache.edit().putString("download",offer.getString("sha256")).apply();
                return true;
            }finally{part.delete();}
        }
        if(!"updateInstall".equals(op))throw new Exception("未知更新操作");
        try{verify(apk);}catch(Exception e){apk.delete();cache.edit().remove("download").apply();throw e;}
        if(!app.getPackageManager().canRequestPackageInstalls()){
            app.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:"+app.getPackageName())));
            return false;
        }
        PackageInstaller installer=app.getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams options=new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        options.setAppPackageName(app.getPackageName());
        options.setSize(apk.length());
        if(Build.VERSION.SDK_INT>=31)options.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_REQUIRED);
        int id=installer.createSession(options);
        try(PackageInstaller.Session session=installer.openSession(id)){
            try(InputStream in=new FileInputStream(apk);OutputStream out=session.openWrite("base.apk",0,apk.length())){
                byte[] buf=new byte[32768];
                for(int n;(n=in.read(buf))!=-1;)out.write(buf,0,n);
                session.fsync(out);
            }
            Intent intent=new Intent(app,Result.class);
            int flags=PendingIntent.FLAG_UPDATE_CURRENT|(Build.VERSION.SDK_INT>=31?PendingIntent.FLAG_MUTABLE:0);
            session.commit(PendingIntent.getBroadcast(app,id,intent,flags).getIntentSender());
            return true;
        }catch(Exception e){installer.abandonSession(id);throw e;}
    }
    public static final class Result extends BroadcastReceiver{
        @Override public void onReceive(Context context,Intent intent){
            int status=intent.getIntExtra(PackageInstaller.EXTRA_STATUS,PackageInstaller.STATUS_FAILURE);
            if(status==PackageInstaller.STATUS_PENDING_USER_ACTION){
                Intent confirm=intent.getParcelableExtra(Intent.EXTRA_INTENT);
                if(confirm!=null)try{context.startActivity(confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));return;}catch(Exception ignored){}
            }
            if(status!=PackageInstaller.STATUS_SUCCESS)Toast.makeText(context,
              status==PackageInstaller.STATUS_FAILURE_ABORTED?"已取消安装":"系统未完成安装，请重试",Toast.LENGTH_LONG).show();
        }
    }
}
