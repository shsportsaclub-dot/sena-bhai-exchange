package com.shsportsclub.senabhai;
public final class OriginPolicyTest {
    static void check(boolean ok) { if(!ok) throw new AssertionError("Unexpected navigation policy"); }
    public static void main(String[] args) {
        check(OriginPolicy.inside(OriginPolicy.HOME));
        check(OriginPolicy.inside(OriginPolicy.HOME+"?demo=1"));
        check(OriginPolicy.https("https://www.fancode.com/"));
        check(!OriginPolicy.inside("https://www.fancode.com/"));
        for(String address:new String[]{"http://sena-bhai-exchange.onrender.com/","file:///tmp/file.html",
             "https://sena-bhai-exchange.onrender.com:444/","https://login@sena-bhai-exchange.onrender.com/",
             "https://sena-bhai-exchange.onrender.com.example.org/","javascript:void(0)"}) {
            check(!OriginPolicy.inside(address));
        }
        System.out.println("Android HTTPS navigation checks passed");
    }
}
