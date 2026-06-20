import 'dart:convert';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;

class LoginScreen extends StatelessWidget {
  const LoginScreen({super.key});

  @override
  Widget build(BuildContext context) {
    TextEditingController usernameController = TextEditingController();
    TextEditingController passwordController = TextEditingController();

    Future<void> loginUser(String username, String password) async {

      // Send HTTP POST request to login endpoint
      final response = await http.post(
        Uri.parse('http://10.0.0.104:8000/login'),
        headers: <String, String>{
          'Content-Type': 'application/json; charset=UTF-8',
    },
      body: jsonEncode(<String, String>{
      'username': username,
      'password': password,
      })
      );
    
      if (response.statusCode == 200) {
        // Login successful, navigate to home screen or perform other actions
        final SharedPreferences prefs = await SharedPreferences.getInstance();
        await prefs.setString('username', username);
        Navigator.pop(context, true);

        // ScaffoldMessenger.of(context).showSnackBar(
        //   const SnackBar(
        //     content: Text('Registration Successful'),
        //   ),
        // );
      } else {
        // Login failed, handle error
        print('Login failed: ${response.body}');
        // Show error message to the user
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Login failed'),
          ),
        );
      }
    }
    

    return Scaffold(
      appBar: AppBar(
        title: const Text('Login'),
      ),
      body: Padding(
        padding: const EdgeInsets.all(16.0),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            TextFormField(
              controller: usernameController,
              decoration: const InputDecoration(
                labelText: 'Username',
              ),
            ),
            const SizedBox(height: 20),
            TextFormField(
              controller: passwordController,
              obscureText: true, // Hide the password text
              decoration: const InputDecoration(
                labelText: 'Password',
              ),
            ),
            const SizedBox(height: 20),
            ElevatedButton(
              onPressed: () async {
                String username = usernameController.text.trim();
                String password = passwordController.text.trim();
                // Validate input fields
                if (username.isNotEmpty && password.isNotEmpty) {
                  await loginUser(username, password); // Wait for login to complete
                  Navigator.pop(context, true); // Pop only if login was successful
                } else {
                  // Show error message if fields are empty
                  ScaffoldMessenger.of(context).showSnackBar(
                    const SnackBar(
                      content: Text('Please enter username and Password'),
                    ),
                  );
                }
              },
              child: const Text('Login'),
            ),
          ],
        ),
      ),
    );
  }
}