package chat.onemail.mobile;

import java.io.*;
import java.net.*;
import java.util.Locale;
import javax.net.ssl.HttpsURLConnection;
import android.graphics.BitmapFactory;

// No cookies, mail credentials, referrers, redirects or active image formats.
final class MailImage {
    static String load(String raw) throws Exception {
        if(raw.length()>4096)throw new IOException();
        URI url=new URI(raw);
        String host=url.getHost();
        if(!"https".equals(url.getScheme())||url.getUserInfo()!=null||host==null||
            (url.getPort()!=-1&&url.getPort()!=443)||!host.contains("."))throw new IOException();
        for(InetAddress ip:InetAddress.getAllByName(host)){
            byte[] b=ip.getAddress();
            if(ip.isAnyLocalAddress()||ip.isLoopbackAddress()||ip.isLinkLocalAddress()||
               ip.isSiteLocalAddress()||ip.isMulticastAddress()||
               (b.length==16&&(b[0]&0xfe)==0xfc)||(b.length==4&&b[0]==100&&(b[1]&0xc0)==64))
                throw new IOException();
        }
        HttpsURLConnection c=(HttpsURLConnection)url.toURL().openConnection();
        try{
            c.setInstanceFollowRedirects(false);
            c.setUseCaches(false);c.setConnectTimeout(5000);c.setReadTimeout(8000);
            if(c.getResponseCode()!=200||c.getContentLengthLong()>1500000)throw new IOException();
            String mime=String.valueOf(c.getContentType()).split(";")[0].trim().toLowerCase(Locale.ROOT);
            if(!mime.matches("image/(jpeg|png|webp|gif)"))throw new IOException();
            ByteArrayOutputStream out=new ByteArrayOutputStream();
            try(InputStream in=c.getInputStream()){
                byte[] buf=new byte[8192];
                for(int n;(n=in.read(buf))!=-1;){
                    if(out.size()+n>1500000)throw new IOException();
                    out.write(buf,0,n);
                }
            }
            byte[] bytes=out.toByteArray();
            BitmapFactory.Options size=new BitmapFactory.Options();
            size.inJustDecodeBounds=true;
            BitmapFactory.decodeByteArray(bytes,0,bytes.length,size);
            if(!mime.equals(size.outMimeType)||size.outWidth<1||size.outHeight<1||
               (long)size.outWidth*size.outHeight>10000000)throw new IOException();
            return "data:"+mime+";base64,"+java.util.Base64.getEncoder().encodeToString(bytes);
        }finally{c.disconnect();}
    }
}
