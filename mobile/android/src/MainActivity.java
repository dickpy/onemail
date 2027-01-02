package chat.onemail.mobile;

import android.app.Activity;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.view.Gravity;
import android.widget.FrameLayout;
import android.widget.TextView;
import android.os.Bundle;
import android.net.Uri;
import android.provider.OpenableColumns;
import android.database.Cursor;
import android.content.Intent;
import android.content.SharedPreferences;
import android.security.keystore.*;
import android.util.Base64;
import android.webkit.*;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;

import javax.mail.Part;
import org.json.*;
import java.io.*;

import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.concurrent.*;

public final class MainActivity extends Activity {
    private static final String ORIGIN="https://appassets.androidplatform.net/";
    private final ExecutorService inboxPool=Executors.newFixedThreadPool(3);
    private final ExecutorService readPool=Executors.newFixedThreadPool(2);
    private final ExecutorService flagPool=Executors.newSingleThreadExecutor();
    private final ExecutorService sendPool=Executors.newSingleThreadExecutor();
    private final ExecutorService aiPool=Executors.newFixedThreadPool(2);
    private final ExecutorService preload=Executors.newSingleThreadExecutor();
    private final ExecutorService imagePool=Executors.newFixedThreadPool(2);
    private final ExecutorService updates=Executors.newSingleThreadExecutor();
    private Updater updater;
    void progress(int percent){
        runOnUiThread(()->{if(web!=null)web.evaluateJavascript("window.dispatchEvent(new CustomEvent('updateProgress',{detail:"+percent+"}))",null);});
    }
    private final ExecutorService worker=Executors.newSingleThreadExecutor();
    private final ExecutorService writer=Executors.newSingleThreadExecutor();
    private final ConcurrentHashMap<String,Uri> picks=new ConcurrentHashMap<>();
    private int picker=-1;
    private WebView web;
    private FrameLayout launch;

    private void showLaunch() {
        FrameLayout root=new FrameLayout(this);
        root.addView(web);
        launch=new FrameLayout(this);
        TextView brand=new TextView(this);
        brand.setGravity(Gravity.CENTER);
        launch.addView(brand,new FrameLayout.LayoutParams(-2,-2,Gravity.CENTER));
        launch.setBackground(new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,
            new int[]{0xffeaf5ff,0xffffffff,0xffffffff}));
        brand.setText("onemail");
        brand.setTextSize(21);
        brand.setTextColor(0xff152239);
        brand.setTypeface(android.graphics.Typeface.DEFAULT_BOLD);
        Drawable icon=getApplicationInfo().loadIcon(getPackageManager());
        int size=Math.round(76*getResources().getDisplayMetrics().density);
        icon.setBounds(0,0,size,size);
        brand.setCompoundDrawables(null,icon,null,null);
        brand.setCompoundDrawablePadding(size/7);
        launch.setClickable(true);
        root.addView(launch);
        setContentView(root);
        launch.postDelayed(()->{
            if (launch==null || web==null) return;
            brand.setTextSize(15);
            brand.setText("启动时间较长，点此重试");
            launch.setOnClickListener(v->recreate());
        },15000);
    }
    private File saving;
    private SharedPreferences prefs;
    private static final String ALIAS="onemail-mobile-1";

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        updater=new Updater(this);
        prefs=getSharedPreferences("private",MODE_PRIVATE);
        getWindow().setStatusBarColor(0xffeaf5ff);
        getWindow().setNavigationBarColor(0xffffffff);
        getWindow().getDecorView().setSystemUiVisibility(0x2010);
        web=new WebView(this);
        WebSettings settings=web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setBlockNetworkLoads(true);
        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest r) {return true;}
            @Override public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest req) {
                String uri=req.getUrl().toString();
                if (uri.startsWith(ORIGIN)) {
                    String path=uri.substring(ORIGIN.length());
                    if (path.matches("[a-zA-Z0-9_./-]+") && !path.contains("..")) try {
                        String type=path.endsWith(".js")?"application/javascript":path.endsWith(".css")?"text/css":
                            path.endsWith(".html")?"text/html":path.endsWith(".svg")?"image/svg+xml":"image/png";
                        return new WebResourceResponse(type,"UTF-8",getAssets().open(path));
                    } catch(IOException ignored) {}
                }
                return new WebResourceResponse("text/plain","UTF-8",null);
            }
        });
        web.addJavascriptInterface(new Bridge(),"Onemail");
        showLaunch();
        web.loadUrl(ORIGIN+"index.html");
    }

    private synchronized SecretKey key() throws Exception {
        KeyStore ks=KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        if(ks.containsAlias(ALIAS)) return (SecretKey)ks.getKey(ALIAS,null);
        KeyGenerator gen=KeyGenerator.getInstance("AES","AndroidKeyStore");
        gen.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes("GCM").setEncryptionPaddings("NoPadding").build());
        return gen.generateKey();
    }
    private void put(String name,JSONObject value) throws Exception {
        Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE,key());
        cipher.updateAAD(name.getBytes(StandardCharsets.UTF_8));
        byte[] bytes=cipher.doFinal(value.toString().getBytes(StandardCharsets.UTF_8));
        String entry=Base64.encodeToString(cipher.getIV(),Base64.NO_WRAP)+"."+Base64.encodeToString(bytes,Base64.NO_WRAP);
        if(!prefs.edit().putString(name,entry).commit()) throw new IOException("保存失败");
    }
    private JSONObject get(String name) throws Exception {
        if(!prefs.contains(name)) throw new Exception("请先配置账号");
        String[] pair=prefs.getString(name,"").split("\\.");
        Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE,key(),new GCMParameterSpec(128,Base64.decode(pair[0],0)));
        cipher.updateAAD(name.getBytes(StandardCharsets.UTF_8));
        return new JSONObject(new String(cipher.doFinal(Base64.decode(pair[1],0)),StandardCharsets.UTF_8));
    }

    private ModelClient models() throws Exception {
        boolean has=prefs.contains("channels");
        return new ModelClient(has?get("channels"):new JSONObject(),!has&&prefs.contains("model")?get("model"):null);
    }
    private JSONObject mailData(JSONObject input) throws Exception {
        String email=input.getString("email"),id="mail:"+email;
        if("demo@onemail.example".equalsIgnoreCase(email))throw new Exception("请填写实际邮箱地址");
        if(input.optBoolean("editing")!=prefs.contains(id))throw new Exception("邮箱状态已改变，请重新打开设置");
        JSONObject out=new JSONObject();
        for(String field:new String[]{"email","provider","imap","smtp","imapPort","smtpPort"})out.put(field,input.get(field));
        String secret=input.optString("password");
        if(secret.isEmpty()&&input.optBoolean("editing")){
            JSONObject old=get(id);
            for(String k:new String[]{"imap","smtp","imapPort","smtpPort"})
                if(!out.getString(k).equals(old.getString(k)))throw new Exception("服务器已更改，请重新填写授权码");
            secret=old.getString("password");
        }
        if(secret.isEmpty())throw new Exception("请输入授权码");
        return out.put("password",secret);
    }

    private Object handle(String op,JSONObject data) throws Exception {
        String email=data.optString("email");
        String id="mail:"+email;
        switch(op){
            case "updateCheck":case "updateDownload":case "updateInstall":return updater.handle(op,data);
            case "settings":
                JSONArray accounts=new JSONArray();
                JSONObject providers=new JSONObject();
                for(String k:prefs.getAll().keySet()) if(k.startsWith("mail:")){
                    accounts.put(k.substring(5));
                    try {String p=get(k).optString("provider");if(!p.isEmpty())providers.put(k.substring(5),p);} catch(Exception ignored){}
                }
                JSONObject settings=new JSONObject().put("accounts",accounts).put("providers",providers);
                return models().describe(settings);
            case "mailDetails":
                JSONObject details=get(id);
                details.remove("password");
                return details;
            case "openLink":
                java.net.URI target=new java.net.URI(data.getString("url"));
                if(!"https".equals(target.getScheme())||target.getHost()==null||target.getUserInfo()!=null||target.toASCIIString().length()>4096)
                    throw new Exception("仅可打开安全格式的 HTTPS 地址");
                runOnUiThread(()->new android.app.AlertDialog.Builder(this).setTitle("在浏览器中打开？")
                    .setMessage(target.toASCIIString()).setNegativeButton("取消",null)
                    .setPositiveButton("打开",(d,w)->{
                        try{startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(target.toASCIIString())).addCategory(Intent.CATEGORY_BROWSABLE));}
                        catch(Exception blocked){show("无法打开浏览器");}
                    }).show());
                return true;
            case "help":
                String link;
                try(BufferedReader reader=new BufferedReader(new InputStreamReader(getAssets().open("links.json"),StandardCharsets.UTF_8))){
                    StringBuilder buf=new StringBuilder();
                    for(String s;(s=reader.readLine())!=null;)buf.append(s);
                    link=new JSONObject(buf.toString()).getString(data.getString("page"));
                }
                if(!link.startsWith("https://"))throw new Exception("链接无效");
                startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(link)).addCategory(Intent.CATEGORY_BROWSABLE));
                return true;
            case "model":case "removeModel":case "activateModel":
                put("channels",models().change(op,data));
                prefs.edit().remove("model").apply();
                return true;
            case "ask":case "models":case "testModel":return models().call(op,data);
            case "writingRead":
                return prefs.contains("writing:"+email)?get("writing:"+email):new JSONObject();
            case "writingWrite":
                if(!prefs.contains(id))throw new Exception("邮箱已移除");
                put("writing:"+email,data.getJSONObject("data"));
                return true;
            case "draftRead":
                return prefs.contains("draft:"+email)?get("draft:"+email):new JSONObject();
            case "draftWrite":
                if(!prefs.contains(id)) throw new Exception("邮箱已移除");
                put("draft:"+email,data.getJSONObject("draft"));
                return true;
            case "remove":
                MailClient.closeIdle(email);
                return prefs.edit().remove(id).remove("draft:"+email).remove("writing:"+email).commit();
            case "add":
                JSONObject input=mailData(data);
                MailClient client=new MailClient(input);
                client.check(true);
                runOnUiThread(()->{if(web!=null)web.evaluateJavascript("window.dispatchEvent(new Event('mailSmtp'))",null);});
                client.check(false);
                MailClient.closeIdle(email);
                put(id,input);
                return true;
            case "forget": picks.remove(data.getString("token"));return true;
            case "overview": return new MailClient(get(id)).run("sync",data,this);
            case "folders":case "folderList":case "folderRead":case "folderDownload":
            case "mailImage":return MailImage.load(data.getString("url"));
            case "prefetch":case "sync":case "flag":case "read":case "send":case "download":case "preview":
                return new MailClient(get(id)).run(op,data,this);
            default: throw new Exception("未知操作");
        }
    }

    public final class Bridge {
        @JavascriptInterface public void ready() {
            runOnUiThread(()->{
                if(web==null || launch==null) return;
                web.postVisualStateCallback(1,new WebView.VisualStateCallback(){
                    @Override public void onComplete(long requestId) {
                        if (launch==null || web==null) return;
                        FrameLayout cover=launch;
                        launch=null;
                        cover.animate().alpha(0f).setDuration(160).withEndAction(()->{
                            if(cover.getParent() instanceof FrameLayout)
                                ((FrameLayout)cover.getParent()).removeView(cover);
                        }).start();
                    }
                });
            });
        }
        @JavascriptInterface public void request(int seq,String op,String raw){
            if ("pick".equals(op)) {
                runOnUiThread(()->{
                    if(picker!=-1){finishPick(seq,null,"请先完成文件选择");return;}
                    picker=seq;
                    try{
                        startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT)
                            .addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"),101);
                    }catch(Exception ex){picker=-1;finishPick(seq,null,"无法打开文件选择器");}
                });
                return;
            }
            ExecutorService lane=op.startsWith("update")?updates:op.startsWith("draft")||op.startsWith("writing")||op.equals("remove")?writer:
                op.equals("ask")?aiPool:op.equals("prefetch")?preload:op.equals("mailImage")?imagePool:
                op.equals("send")?sendPool:op.equals("flag")?flagPool:
                op.equals("read")||op.equals("folderRead")?readPool:
                op.equals("overview")||op.equals("sync")||op.equals("folderList")?inboxPool:worker;
            lane.execute(()->{
                JSONObject response=new JSONObject();
                try {
                    JSONObject request=new JSONObject(raw);
                    if("ask".equals(op)){
                        response.put("value",models().call(op,request,chunk->{
                            String js="window.onModelDelta("+seq+","+JSONObject.quote(chunk)+")";
                            runOnUiThread(()->{if(web!=null)web.evaluateJavascript(js,null);});
                        }));
                    }else response.put("value",handle(op,request));
                }
                catch(Exception ex){
                    String error=ex instanceof javax.mail.AuthenticationFailedException?"登录失败，请检查邮箱授权码和 IMAP 服务":
                        ex instanceof javax.mail.MessagingException?"邮件服务器连接或操作失败，请检查网络、地址与端口":
                        ex instanceof IOException?"网络或文件操作失败，请检查连接":ex.getMessage();
                    try{response.put("error",error==null?"操作失败":error);}catch(JSONException ignored){}
                }
                runOnUiThread(()->{if(web!=null) web.evaluateJavascript("window.onNativeResult("+seq+","+response+")",null);});
            });
        }
    }

    private void finishPick(int seq,JSONObject file,String error){
        if(web==null)return;
        String result=error==null?"{value:"+file+"}":"{error:"+JSONObject.quote(error)+"}";
        web.evaluateJavascript("window.onNativeResult("+seq+","+result+")",null);
    }
    byte[] attachment(String token,int remaining) throws Exception {
        Uri uri=picks.get(token);
        if(uri==null) throw new Exception("请重新选择附件");
        try(InputStream in=getContentResolver().openInputStream(uri)){
            ByteArrayOutputStream out=new ByteArrayOutputStream();
            byte[] buffer=new byte[16384];
            for(int n;(n=in.read(buffer))!=-1;){
                if(out.size()+n>remaining)throw new Exception("附件合计不能超过 8 MB");
                out.write(buffer,0,n);
            }
            return out.toByteArray();
        }
    }

    synchronized void saveFile(Part part,String name) throws Exception {
        if(saving!=null) throw new Exception("请先完成上一次保存");
        File file=File.createTempFile("attachment",null,getCacheDir());
        try(InputStream in=part.getInputStream(); OutputStream out=new FileOutputStream(file)){
            copy(in,out);
        } catch(Exception e){file.delete();throw e;}
        saving=file;
        Intent intent=new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
            .setType("application/octet-stream").putExtra(Intent.EXTRA_TITLE,new File(name).getName());
        runOnUiThread(()->startActivityForResult(intent,100));
    }
    private static void copy(InputStream in,OutputStream out) throws Exception {
        byte[] buffer=new byte[16384];
        int total=0;
        for(int n;(n=in.read(buffer))!=-1;){
            total+=n;
            if(total>25*1024*1024) throw new Exception("附件超过 25 MB");
            out.write(buffer,0,n);
        }
    }
    @Override protected synchronized void onActivityResult(int request,int result,Intent intent){
        super.onActivityResult(request,result,intent);
        if(request==101 && picker!=-1){
            int seq=picker;
            picker=-1;
            Uri uri=result==RESULT_OK && intent!=null?intent.getData():null;
            if(uri==null || !"content".equals(uri.getScheme())){finishPick(seq,null,null);return;}
            worker.execute(()->{
                try(Cursor c=getContentResolver().query(uri,new String[]{OpenableColumns.DISPLAY_NAME,OpenableColumns.SIZE},null,null,null)){
                    if(c==null || !c.moveToFirst())throw new IOException();
                    String token=java.util.UUID.randomUUID().toString();
                    String name=c.getString(0);
                    JSONObject file=new JSONObject().put("token",token).put("name",name==null?"附件":new File(name).getName())
                            .put("size",c.isNull(1)?-1:c.getLong(1));
                    picks.put(token,uri);
                    runOnUiThread(()->finishPick(seq,file,null));
                }catch(Exception ex){runOnUiThread(()->finishPick(seq,null,"无法读取文件，请重新选择"));}
            });
            return;
        }
        if(request!=100 || saving==null) return;
        File file=saving;
        saving=null;
        if(result!=RESULT_OK || intent==null) {file.delete();return;}
        Uri dest=intent.getData();
        worker.execute(()->{
            try(InputStream in=new FileInputStream(file);OutputStream out=getContentResolver().openOutputStream(dest)){
                copy(in,out);
                show("附件已保存");
            }catch(Exception ex){show("保存失败");}
            finally{file.delete();}
        });
    }
    private void show(String text){runOnUiThread(()->android.widget.Toast.makeText(this,text,0).show());}
    @Override public void onBackPressed(){
        web.evaluateJavascript("!!window.mobileBack?.()",result->{if(!"true".equals(result)) moveTaskToBack(true);});
    }
    @Override protected void onDestroy(){
        aiPool.shutdownNow();preload.shutdownNow();imagePool.shutdownNow();
        readPool.shutdownNow();flagPool.shutdownNow();sendPool.shutdownNow();
        updates.shutdownNow();
        inboxPool.shutdownNow();
        worker.shutdownNow();
        writer.shutdown();
        MailClient.closeIdle();
        web.destroy(); web=null;
        super.onDestroy();
    }
}
